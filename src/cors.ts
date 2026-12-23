// ==================================================================================
// cors.ts
// ----------------------------------------------------------------------------------
// Description:   adding CORS headers
//                for Node.js
// Copyright:     (c) 2025
// Author:        Sebastian Hildebrandt
// ----------------------------------------------------------------------------------
// Contributors:  -
// ----------------------------------------------------------------------------------
// Usage:
//
// import cors from '@lib/cors';
// app.use(cors({
//    origin: ...             // String | String[] | Function ... sets `Access-Control-Allow-Origin`, default is '*'.
//                            // Array = allowlist of origins; Function (ctx) => origin for dynamic decisions.
//                            // With credentials: true an explicit origin (string/array/function) is required —
//                            // arbitrary request origins are never reflected together with credentials.
//    exposeHeaders: ...      // Array  ... sets `Access-Control-Expose-Headers`
//    maxAge: ...             // String | Number ... sets `Access-Control-Expose-Headers`
//    credentials: ...        // Boolean  ... sets `Access-Control-Allow-Credentials`
//    allowMethods: ...       // Array  ... sets `Access-Control-Allow-Methods`, default is ['GET', 'PUT', 'POST', 'DELETE', 'HEAD', 'OPTIONS']
//    allowHeaders: ...       // Array  ... sets `Access-Control-Allow-Headers`
// }));
// returns an object with all CLI Arguments parsed
// ----------------------------------------------------------------------------------
// License:       MIT
// ==================================================================================

import type { CorsOptions } from './app.interface';

export default (options: CorsOptions = {}) => {
  const defaultOptions: CorsOptions = {
    allowMethods: ['GET', 'PUT', 'POST', 'DELETE', 'HEAD'],
    credentials: false,
    maxAge: 3600 // 1h
  };
  options = { ...defaultOptions, ...options };

  return async (ctx?: any, next?: any) => {
    // request origin (the actual cross-origin source)
    const requestOrigin = ctx.get('Origin');

    let origin;
    if (typeof options.origin === 'function') {
      origin = options.origin(ctx);
    } else if (Array.isArray(options.origin)) {
      origin = options.origin.includes(requestOrigin) ? requestOrigin : '';
    } else {
      origin = options.origin || '*';
    }

    // the response depends on the request origin -> keep shared caches from
    // serving one origin's CORS headers to another
    if (typeof options.origin === 'function' || Array.isArray(options.origin) || options.credentials === true) {
      ctx.vary('Origin');
    }

    // Credentials require an explicitly configured origin (string, allowlist
    // or function). Reflecting arbitrary request origins together with
    // `Access-Control-Allow-Credentials: true` would let any website read
    // credentialed responses — so we refuse instead.
    if (options.credentials === true && (!origin || origin === '*')) {
      return await next();
    }

    if (!origin) {
      return await next();
    }

    // Access-Control-Allow-Methods
    ctx.set('Access-Control-Allow-Methods', (options.allowMethods ?? []).join(','));
    // Access-Control-Allow-Origin
    ctx.set('Access-Control-Allow-Origin', origin);

    // Access-Control-Max-Age
    if (options.maxAge) {
      ctx.set('Access-Control-Max-Age', String(options.maxAge));
    }
    if (options.credentials === true) {
      ctx.set('Access-Control-Allow-Credentials', 'true');
    }
    // Access-Control-Allow-Headers
    if (options.allowHeaders) {
      ctx.set('Access-Control-Allow-Headers', options.allowHeaders.join(','));
    } else if (ctx.get('Access-Control-Request-Headers')) {
      ctx.set('Access-Control-Allow-Headers', ctx.get('Access-Control-Request-Headers'));
    }
    // Request
    if (options.exposeHeaders) {
      ctx.set('Access-Control-Expose-Headers', options.exposeHeaders.join(','));
    }

    if (ctx.method === 'OPTIONS') {
      ctx.status = 204; // No Content
    } else {
      try {
        await next();
      } catch (err: any) {
        // Koa drops all headers on errors except err.headers; without CORS headers browsers hide the real status
        if (typeof err === 'object' && err !== null) {
          const corsHeaders = Object.entries(ctx.response.headers).filter(([name]) => name === 'vary' || name.startsWith('access-control-'));
          err.headers = { ...Object.fromEntries(corsHeaders), ...err.headers };
        }
        throw err;
      }
    }
  };
};
