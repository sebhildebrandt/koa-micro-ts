// ==================================================================================
// autoRoute.ts
// ----------------------------------------------------------------------------------
// Description:   loads routes based on definitions in server/routes/
//                for Node.js
// Copyright:     (c) 2021
// Author:        Sebastian Hildebrandt
// ----------------------------------------------------------------------------------
// Contributors:  -
// ----------------------------------------------------------------------------------
// Usage:
//
// ----------------------------------------------------------------------------------
// License:       MIT
// ==================================================================================

/**
 * ==================================================
 * Module Dependencies
 * ==================================================
 */

import Router from '@koa/router';
import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { attachRouteMeta, autoDocEntry, mergeDeep, parseFileApiDoc, parseReducedDocs } from './apiDoc';
import { LogLevels } from './log';
import { normalizeScopes, scopesMiddleware } from './scopes';
import { assertRouteSchema, validate } from './validate';


const routerSuffixJs = '.route.js';
const routerSuffixTs = '.route.ts';

// Maps the first token of an export name to its HTTP method and an optional
// literal first segment. Kept identical to the historic behaviour for
// backwards compatibility (`get` → `/get`, `set` → `/set`, `star` → wildcard).
const heads: { [key: string]: { method: string; seg?: string } } = {
  index: { method: 'get' },
  list: { method: 'get' },
  get: { method: 'get', seg: 'get' },
  set: { method: 'get', seg: 'set' },
  star: { method: 'get', seg: 'star' },
  detail: { method: 'get', seg: 'detail' },
  post: { method: 'post' },
  put: { method: 'put' },
  delete: { method: 'delete' },
};

/**
 * Turns an exported function name into an HTTP method + URL, relative to the
 * file's base URL. The first token picks the method; every following token is
 * appended as a path segment — `detail` becomes a route parameter, `star` a
 * wildcard, anything else stays a literal segment. This allows arbitrary depth
 * and interleaving literal segments with params, e.g.:
 *   delete_detail_address_detail → DELETE /<base>/:id/address/:id2
 *   post_detail_orders           → POST   /<base>/:id/orders
 *   post_star                    → POST   /<base>{/*path}
 *   put_detail_star              → PUT    /<base>/:id{/*path}
 * Returns null for unknown export names (they are ignored, as before).
 */
export const routeFromExport = (baseUrl: string, key: string): { method: string; url: string } | null => {
  const tokens = key.split('_');
  const head = heads[tokens[0]];
  if (!head) {
    return null;
  }

  let url = baseUrl;
  if (head.seg) {
    url = join(url, `/${head.seg}`);
  }
  for (const token of tokens.slice(1)) {
    url = join(url, `/${token}`);
  }
  url = url.replace(/\\/g, '/');

  // Replace each whole `/detail` segment (from the export name or a `detail`
  // directory) with /:id, /:id2, /:id3, … — segment-exact so a literal like
  // `/details` is left untouched.
  let n = 0;
  url = url.replace(/\/detail(?=\/|$)/g, () => {
    n += 1;
    return n === 1 ? '/:id' : `/:id${n}`;
  });

  // Replace each whole `/star` segment that came from the export name with a
  // named wildcard — path-to-regexp 8 rejects a bare `*`. The slash sits inside
  // the optional group so the route also matches its base, with and without a
  // trailing slash. `star` segments of the file path stay literal, so a `star`
  // directory keeps serving `/star` as before.
  const baseStars = (baseUrl.replace(/\\/g, '/').match(/\/star(?=\/|$)/g) || []).length;
  let seen = 0;
  let w = 0;
  url = url.replace(/\/star(?=\/|$)/g, (match) => {
    seen += 1;
    if (seen <= baseStars) {
      return match;
    }
    w += 1;
    return w === 1 ? '{/*path}' : `{/*path${w}}`;
  });

  return { method: head.method, url };
};

// literal < :param < wildcard per segment; a path ending earlier sorts before a wildcard continuing it
const segmentRanks = (url: string): number[] =>
  url.replace(/\{\/\*/g, '/{*').split('/').filter(Boolean).map((seg) => (seg.startsWith('{*') ? 2 : seg.startsWith(':') ? 1 : 0));

// Registration order decides which route wins, so more specific routes go first:
// /users/me before /users/:id before /users{/*path}, regardless of file or export order.
export const compareRouteSpecificity = (a: string, b: string): number => {
  const ra = segmentRanks(a);
  const rb = segmentRanks(b);
  for (let i = 0; i < Math.max(ra.length, rb.length); i++) {
    const diff = (ra[i] ?? -1) - (rb[i] ?? -1);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
};

// errors are not caught: an unreadable directory must not silently drop its routes
const readdirSyncRecursive = (filePath: string, allFiles: string[]) => {
  const stats = statSync(filePath);

  if (stats.isFile()) {
    // base case
    allFiles.push(filePath);
  } else if (stats.isDirectory()) {
    // induction step
    readdirSync(filePath).forEach((fileName) => {
      if ('.' !== fileName.substring(0, 1)) {
        readdirSyncRecursive(join(filePath, fileName), allFiles);
      }
    });
  }
};

/**
 * ==================================================
 * Get all routes
 * ==================================================
 */

export const autoRoute = async (app: any, routepath: string, mountpoint: string, auth?: boolean): Promise<void> => {
  mountpoint = mountpoint ?? '';
  auth = auth ?? false;
  // dynamic import() resolves relative to this module, not the cwd
  routepath = resolve(routepath);
  // a wrong path must fail loudly instead of mounting zero routes
  statSync(routepath);

  // Wildcards registered earlier swallow everything below their base, including
  // routes added by a later autoRoute() call — a public wildcard would silently
  // shadow authenticated routes. Warn instead of failing silently.
  app.wildcardRoutes = app.wildcardRoutes ?? [];
  const shadowedBy = (method: string, url: string): { method: string; url: string; prefix: string } | undefined =>
    app.wildcardRoutes.find((w: any) => w.method === method && (url === w.prefix || url.startsWith(`${w.prefix}/`)));

  const routes: any = new Router({
    prefix: mountpoint
  });
  const files: any = [];
  const pending: { method: string; url: string; fullUrl: string; handlers: any[] }[] = [];
  let docObj: any = app.apiDocObj;
  const docs = !!(app.apiDoc || app.openApi);

  if (app?.log?.level && app.log.level === LogLevels.all) {
    app.log.note(`\n   Auto-Install Routes: (${auth ? 'private/auth' : 'public'})\n   Path: ${routepath}\n`, false, false);
  }
  readdirSyncRecursive(routepath, files);

  for (const file of files) {
    const root = routepath;
    if (file.endsWith(routerSuffixJs) || file.endsWith(routerSuffixTs)) {


      const relfile = file.substring(root.length).replace(/\\/g, '/');

      const fileName = join(root, relfile);

      if (docs) {
        const doc = parseFileApiDoc(fileName, auth) || {};
        docObj = mergeDeep(docObj, doc);
      }
      const reducedDocs: { [name: string]: string } = docs ? parseReducedDocs(fileName) : {};

      // file URL: Windows drive paths are no valid import specifiers
      const obj = await import(pathToFileURL(fileName).href);
      const docsMeta: any = obj._docs || obj.default?._docs || {};

      // base URL derived from the file path: strip the .route suffix and a
      // trailing `index` segment (per file, not per export). Without a trailing
      // slash the router matches /users and /users/ alike.
      let baseUrl = relfile;
      if (baseUrl.endsWith(routerSuffixJs)) {
        baseUrl = baseUrl.substring(0, baseUrl.length - routerSuffixJs.length);
      }
      if (baseUrl.endsWith(routerSuffixTs)) {
        baseUrl = baseUrl.substring(0, baseUrl.length - routerSuffixTs.length);
      }
      baseUrl = baseUrl.replace(/(^|\/)index$/, '$1').replace(/\/+$/, '') || '/';

      const schemas: Record<string, unknown> = obj._schema || obj.default?._schema || {};
      const scopeDefs: Record<string, unknown> = obj._scopes || obj.default?._scopes || {};
      for (const [name, defs] of [['_schema', schemas], ['_scopes', scopeDefs]] as const) {
        for (const key of Object.keys(defs)) {
          if (!routeFromExport(baseUrl, key) || typeof obj[key] !== 'function') {
            throw new Error(`autoRoute: ${relfile}: ${name}.${key} has no matching route export`);
          }
        }
      }

      const group = docsMeta.group || (mountpoint + baseUrl).replace(/\\/g, '/').replace(/\/+$/, '') || '/';

      // generate routes based on the exported function names
      for (const key in obj) {
        const route = routeFromExport(baseUrl, key);
        if (route) {
          const scopes = scopeDefs[key] ? normalizeScopes(scopeDefs[key], `autoRoute: ${relfile}: _scopes.${key}`) : undefined;
          // scopes always require a verified token, even in a public autoRoute directory
          const secured = auth || !!scopes;
          const middlewares = [];
          if (secured) {
            middlewares.push(app.jwtInstance.middleware());
          }
          if (scopes) {
            middlewares.push(scopesMiddleware(scopes, app.jwtInstance.scopeClaim));
          }
          if (schemas[key]) {
            const label = `autoRoute: ${relfile}: _schema.${key}`;
            middlewares.push(validate(assertRouteSchema(schemas[key], label), label));
          }
          pending.push({ method: route.method, url: route.url, fullUrl: `${mountpoint}${route.url}`, handlers: [...middlewares, obj[key]] });
          if (docs) {
            autoDocEntry(docObj, group, route.method, `${mountpoint}${route.url}`, secured, docsMeta[key] ?? reducedDocs[key]);
            attachRouteMeta(docObj, route.method, `${mountpoint}${route.url}`, { schema: schemas[key], scopes });
          }
          const fullUrl = `${mountpoint}${route.url}`;
          const shadow = shadowedBy(route.method, fullUrl);
          if (shadow) {
            app?.log?.warn(`autoRoute: ${route.method.toUpperCase()} ${fullUrl} is shadowed by the wildcard route ${shadow.url}${secured ? ' — its jwt auth will never run' : ''}`);
          }
          if (app?.log?.level && app.log.level === LogLevels.all) {
            app.log.note(`       ${fullUrl}   ---   ${route.method} - Function: ${key}`, false, false);
          }
        }
      }
    }
  }
  pending.sort((a, b) => compareRouteSpecificity(a.url, b.url));
  for (const route of pending) {
    routes[route.method](route.url, ...route.handlers);
    // Only a wildcard in the last segment swallows everything below its base;
    // `/x{/*path}/foo` matches paths ending in `/foo` and shadows nothing.
    // Registered after the loop: within one call wildcards are sorted last and shadow nothing.
    const terminalWildcard = /\{\/\*path\d*\}$/.exec(route.fullUrl);
    if (terminalWildcard) {
      app.wildcardRoutes.push({ method: route.method, url: route.fullUrl, prefix: route.fullUrl.slice(0, terminalWildcard.index) });
    }
  }
  app.use(routes.routes()).use(routes.allowedMethods());
  if (app?.log?.level && app.log.level === LogLevels.all) {
    app.log.note('', false, false);
  }
  if (docs) {
    app.apiDocObj = docObj;
  }
};
