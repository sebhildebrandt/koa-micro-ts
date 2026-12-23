// --------------------------------------------------------------------
//  _                               _                      _
// | | _____   __ _       _ __ ___ (_) ___ _ __ ___       | |_ ___
// | |/ / _ \ / _` |_____| '_ ` _ \| |/ __| '__/ _ \ _____| __/ __|
// |   < (_) | (_| |_____| | | | | | | (__| | | (_) |_____| |_\__ \
// |_|\_\___/ \__,_|     |_| |_| |_|_|\___|_|  \___/       \__|___/
//
//    Koa TypeScript Microservice Framework - batteries included
//
// --------------------------------------------------------------------

import Router from '@koa/router';
import { createReadStream } from 'node:fs';
import type { Server } from 'node:http';
import gracefulShutdown from 'http-graceful-shutdown';
import Application from 'koa';
import koaBody from 'koa-body';
import helmet from 'koa-helmet';
import { join } from 'node:path';
import { createHtml, healthDocObj, statsDocObj, mergeDeep } from './apiDoc';
import { ApiDocMetaValue, ApiDocsMeta, type Args, type BodyParserOptions, type CorsOptions, type FallbackOptions, type HealthOptions, type JwtOptions, KoaErrors, type OpenApiInfo, type RequestIdOptions, type RouteSchema, type RouteSchemas, type RouteScopes, type ScopeRequirement, type ShutdownOptions, type StandardSchemaV1, type ValidationIssue, type StaticServeOptions } from './app.interface';
import parseArgs from './args';
import { autoRoute } from './autoRoute';
import cors from './cors';
import { createOpenApi } from './openApi';
import { requestId } from './requestId';
import { swaggerUiRouter } from './swaggerUi';
import { requireScopes } from './scopes';
import { validate } from './validate';
import { createRequestStats } from './requestStats';
import { HttpStatusCode } from './httpStatus';
import { createJwt } from './jwt';
import { type iLogOptions, Logger, LogLevels } from './log';
import { serve } from './static';
import validators from './validators';

// strip control chars (CRLF, ANSI escapes) to prevent log forging
// biome-ignore lint/suspicious/noControlCharactersInRegex: control chars are matched on purpose
const stripControlChars = (value: unknown) => String(value).replace(/[\u0000-\u001f\u007f]/g, '');

// CLI values and environment variables arrive as text, so 'false' must not count as true
const isEnabled = (value: unknown) => !['', '0', 'false'].includes(String(value ?? '').trim().toLowerCase());

class KoaMicro extends Application {

  private server?: Server;
  private jwtInstance = createJwt();
  private staticPath: string;

  constructor() {
    super();
    this.development = isEnabled(process.env.DEVELOPMENT);
    this.staticPath = '';
  }

  ready = false;

  helmet = () => {
    this.use(helmet());
  };

  private shutdownOptions?: ShutdownOptions;
  private shuttingDown = false;
  private wiredServer?: Server;
  private removeSignalHandlers?: () => void;

  gracefulShutdown = (options: ShutdownOptions = {}) => {
    if (this.wiredServer) {
      this.log.warn('gracefulShutdown: already enabled, options ignored');
      return;
    }
    this.shutdownOptions = options;
    this.wireShutdown();
  };

  private wireShutdown() {
    const options = this.shutdownOptions;
    if (!this.server || !options || this.wiredServer === this.server) { return; }
    // after a restart the handlers of the closed server would exit the process before the new one has drained
    this.removeSignalHandlers?.();
    this.wiredServer = this.server;
    const signals = (options.signals ?? 'SIGINT SIGTERM').split(' ').filter(Boolean);
    const existing = signals.map((signal) => process.listeners(signal as NodeJS.Signals));
    gracefulShutdown(this.server, {
      ...options,
      preShutdown: async (signal?: string) => {
        // let load balancers drain via /ready before connections are closed
        const wasReady = this.ready;
        this.shuttingDown = true;
        this.ready = false;
        try {
          await options.preShutdown?.(signal);
        } catch (err) {
          // shutdown is aborted and may be retried, so the instance must serve again
          this.shuttingDown = false;
          this.ready = wasReady;
          throw err;
        }
      }
    });
    const added = signals.map((signal, i) => process.listeners(signal as NodeJS.Signals).filter((l) => !existing[i].includes(l)));
    this.removeSignalHandlers = () => {
      signals.forEach((signal, i) => { added[i].forEach((l) => { process.off(signal, l); }); });
    };
  }

  static = (filePath: string, opts?: StaticServeOptions) => {
    this.staticPath = filePath;
    this.use(serve(filePath, opts));
  };

  apiDoc = '';

  // set to true to protect the apiDoc route with jwt.middleware()
  apiDocAuth = false;

  apiDocObj: any = {};

  // path of the OpenAPI 3.1 JSON document, e.g. '/api/openapi.json' (protected by apiDocAuth as well)
  openApi = '';

  openApiInfo: OpenApiInfo = {};

  // path of a Swagger UI page for the openApi document (needs the optional package swagger-ui-dist)
  swaggerUi = '';

  private docsEnabled() {
    return !!(this.apiDoc || this.openApi);
  }

  health = (options?: HealthOptions) => {
    const router = new Router();

    if (!options) { options = {}; }
    if (!options.livePath) { options.livePath = '/live'; }
    if (!options.readyPath) { options.readyPath = '/ready'; }
    router.get(options.livePath, (ctx) => {
      const status: any = {};
      if (process.env.APP_NAME) { status.name = process.env.APP_NAME; }
      if (options?.name) { status.name = options.name; }
      if (process.env.APP_VERSION) { status.version = process.env.APP_VERSION; }
      if (options?.version) { status.version = options.version; }
      status.check = 'liveness';
      status.status = 'up';
      status.resultcode = 200;
      ctx.body = status;
    });

    router.get(options.readyPath, async (ctx) => {
      const status: any = {};
      if (process.env.APP_NAME) { status.name = process.env.APP_NAME; }
      if (options?.name) { status.name = options.name; }
      if (process.env.APP_VERSION) { status.version = process.env.APP_VERSION; }
      if (options?.version) { status.version = options.version; }
      status.check = 'readyness';
      status.status = 'not ready';
      ctx.status = 503; // service unavailable
      if (!this.shuttingDown && options?.isReady) {
        let res = false;
        try {
          res = await options.isReady();
        } catch {
          res = false;
        }
        if (res) {
          status.status = 'ready';
          ctx.status = 200;
        }
      } else if (this.ready) {
        status.status = 'ready';
        ctx.status = 200;
      }
      status.resultcode = ctx.status;
      ctx.body = status;
    });

    this
      .use(router.routes())
      .use(router.allowedMethods());
    if (this.docsEnabled()) {
      const healthDoc = healthDocObj(options.readyPath, options.livePath);
      // this.apiDocObj = { ...this.apiDocObj, ...healthDoc }
      this.apiDocObj = mergeDeep(this.apiDocObj, healthDoc);
    }
  };

  stats = (statsPath = '/stats', auth = false) => {
    const { requestStats, requestStatsMiddleware } = createRequestStats();
    this.use(requestStatsMiddleware);
    const router = new Router();
    const handler = (ctx: any) => {
      ctx.body = {
        message: "Request statistics",
        stats: requestStats
      };
      ctx.status = 200;
    };
    if (auth) {
      router.get(statsPath, this.jwtInstance.middleware(), handler);
    } else {
      router.get(statsPath, handler);
    }
    this.use(router.routes());
    if (this.docsEnabled()) {
      const statsDoc = statsDocObj(statsPath);
      this.apiDocObj = mergeDeep(this.apiDocObj, statsDoc);
    }
  };

  newRouter = (prefix?: string) => {
    return new Router({
      prefix
    });
  };
  useRouter = (router: Router) => {
    this
      .use(router.routes())
      .use(router.allowedMethods());
  };

  validate = (schema: RouteSchema) => validate(schema);

  // use after jwt.middleware(): 401 without verified token, 403 if a required scope is missing
  requireScopes = (requirement: ScopeRequirement) => requireScopes(requirement, this.jwtInstance.scopeClaim);

  requestId = (options: RequestIdOptions = {}) => {
    this.use(requestId(options));
  };

  cors = (options: CorsOptions = {}) => {
    this.use(cors(options));
  };

  jwt = (options: JwtOptions = {}) => {
    this.jwtInstance.init(options);
    return this.jwtInstance;
  };

  start = async (port = 3000, host?: string): Promise<Server> => {
    if (this.server?.listening) { throw new Error('start: server is already running'); }
    // if APIDox is enabled, add route
    if (this.apiDoc) {
      const router = new Router();
      const html = createHtml(this.apiDocObj);
      const handler = async (ctx: any) => {
        ctx.status = 200;
        ctx.body = html;
      };
      if (this.apiDocAuth) {
        router.get(this.apiDoc, this.jwtInstance.middleware(), handler);
      } else {
        router.get(this.apiDoc, handler);
      }
      this
        .use(router.routes())
        .use(router.allowedMethods());
    }

    if (this.openApi) {
      const router = new Router();
      const spec = createOpenApi(this.apiDocObj, this.openApiInfo);
      const handler = async (ctx: any) => {
        ctx.body = spec;
      };
      if (this.apiDocAuth) {
        router.get(this.openApi, this.jwtInstance.middleware(), handler);
      } else {
        router.get(this.openApi, handler);
      }
      this.use(router.routes());
    }

    if (this.swaggerUi) {
      if (!this.openApi) {
        throw new Error('app.swaggerUi requires app.openApi to be set');
      }
      if (this.apiDocAuth) {
        this.log.warn('swaggerUi: the OpenAPI document is protected by apiDocAuth, Swagger UI cannot load it without a token');
      }
      this.use(swaggerUiRouter(this.swaggerUi, this.openApi, this.openApiInfo.title ?? process.env.APP_NAME).routes());
    }

    const server = this.listen(port, host);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.once('listening', () => {
        server.off('error', reject);
        resolve();
      });
    });
    this.server = server;
    this.shuttingDown = false;
    this.wireShutdown();
    return server;
  };

  log = new Logger({
    level: LogLevels.none
  });

  autoRoute = async (routepath: string, mountpoint?: string, auth?: boolean) => {
    mountpoint = mountpoint ?? '';
    auth = auth ?? false;
    await autoRoute(this, routepath, mountpoint, auth);
  };

  logger(options: iLogOptions) {
    this.log = new Logger(options);
    if (this.log.logLevel() >= LogLevels.info) {
      this.use(this.logMiddleware());
    }
    return this.log;
  }

  args: Args = {};

  development: boolean;

  private catchErrorsFn = async (ctx: any, next: any) => {
    try {
      await next();
    } catch (error: any) {
      const err: any = error ?? {};
      let status = Number.isInteger(err.status) ? err.status : 500;
      if (status < 400 || status > 599) { status = 500; }
      const code = err.code || -1;
      const message = err.message || 'Error';
      const description = err.description || '';

      const rid = ctx.state?.requestId ? `, Request-Id: ${ctx.state.requestId}` : '';
      this.log.error(stripControlChars(`Status: ${status}, Code: ${code}, Message: ${message}, Description: ${description}${rid}`));
      // never leak internal error details on 5xx in production (Koa `err.expose` convention)
      const expose = this.development || err.expose === true || status < 500;
      ctx.status = status;
      // same as Koa's default error handler, e.g. Retry-After
      if (typeof err.headers === 'object' && err.headers !== null) { ctx.set(err.headers); }
      ctx.type = 'application/json';
      ctx.body = JSON.stringify(expose ? {
        status,
        code,
        message,
        description
      } : {
        status,
        code: -1,
        message: 'Internal Server Error',
        description: ''
      });
      // Koa prints the stack trace to STDERR unless the app has its own 'error' listener
      if (status >= 500) {
        this.emit('error', error instanceof Error ? error : new Error(`non-error thrown: ${message}`), ctx);
      }
    }
  };

  private logMiddleware() {
    function time(start: number) {
      const delta = Date.now() - start;
      return delta < 10000 ? `${delta}ms` : `${Math.round(delta / 1000)}s`;
    }

    function len(ctx: any) {
      let result = '';
      if (![204, 205, 304].includes(ctx.status) && ctx.length) {
        result += `${ctx.length} Bytes`;
      }
      return result;
    }

    return async (ctx: any, next: any) => {

      const start = ctx[Symbol.for('request-received.startTime')]
        ? ctx[Symbol.for('request-received.startTime')].getTime()
        : Date.now();

      const url = stripControlChars(ctx.originalUrl);

      const rid = ctx.state?.requestId ? ` [${ctx.state.requestId}]` : '';

      try {
        this.log.http(`  <-- ${ctx.method} ${url}${rid}`);
        await next();
        if (ctx.status < 400) {
          this.log.http(`  --> ${ctx.method} ${url} ${ctx.status || 500} ${time(start)} ${len(ctx)}${rid}`);
        } else {
          this.log.error(`  --> ${ctx.method} ${url} ${ctx.status || 500} ${time(start)} ${len(ctx)}${rid}`);
        }
      } catch (err: any) {
        this.log.error(`  xxx ${ctx.method} ${url} ${err.status || 500} ${time(start)}${rid}`);
        throw err;
      }
    };
  }

  private apiHistoryFallbackMiddleware(options?: FallbackOptions) {
    const staticPath = this.staticPath;
    return (ctx: any, next: any) => {
      if (!staticPath) { return next(); }
      if (ctx.method !== 'GET' && ctx.method !== 'HEAD') { return next(); }
      // doc pages are mounted in start(), after this middleware
      const isDocPage = [this.apiDoc, this.openApi, this.swaggerUi].filter(Boolean).map((p) => p.replace(/\/+$/, ''))
        .some((p) => ctx.path === p || ctx.path === `${p}/`);
      if (isDocPage) { return next(); }
      if (!ctx.headers || typeof ctx.headers.accept !== 'string') { return next(); }
      const path = ctx.path;
      if (ctx.headers.accept.indexOf('application/json') >= 0) { return next(); }
      if (ctx.headers.accept.indexOf('text/html') === -1 && ctx.headers.accept.indexOf('*/*') === -1) { return next(); }
      if (path.indexOf('.') !== -1) { return next(); }

      let ignore: any;
      if (options?.ignore && typeof options.ignore === 'string') {
        ignore = [options.ignore];
      } else {
        ignore = options ? options.ignore : null;
      }
      if (ignore?.length) {
        let found = false;
        ignore.forEach((item: string) => {
          if (path.indexOf(item) !== -1) {
            found = true;
          }
        });
        if (found) { return next(); }
      }
      const redirectUrl = options?.index ? options.index : '/index.html';
      ctx.url = redirectUrl;

      // serve this file
      const src = createReadStream(join(staticPath, redirectUrl));
      ctx.response.set("Content-Type", "text/html; charset=utf-8");
      ctx.body = src;
    };
  }

  apiHistoryFallback(options?: FallbackOptions) {
    this.use(this.apiHistoryFallbackMiddleware(options));
  }

  catchErrors() {
    this.use(this.catchErrorsFn);
  }
  parseArgs(alias?: Record<string, string>) {
    this.args = parseArgs(alias);
    const development = this.args.development ?? this.args.dev;
    if (development !== undefined) {
      this.development = isEnabled(development);
    }
  }
  bodyParser(bodyParserOptions: BodyParserOptions) {
    // set body parser options
    this.use(koaBody(bodyParserOptions));

  }
  close(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.server?.listening) { resolve(); return; }
      this.server.close((err) => { if (err) { reject(err); } else { resolve(); } });
    });
  }
}
const app = new KoaMicro();

export type { Args, CorsOptions, HealthOptions, JwtOptions, OpenApiInfo, RequestIdOptions, RouteSchema, RouteSchemas, RouteScopes, ScopeRequirement, ShutdownOptions, StandardSchemaV1, ValidationIssue };
export {
  ApiDocMetaValue, ApiDocsMeta,
  app, Application, HttpStatusCode,
  KoaErrors, KoaMicro, LogLevels,
  validators
};

