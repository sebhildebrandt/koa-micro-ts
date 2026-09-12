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
import { join } from 'node:path';
import { autoDocEntry, mergeDeep, parseFileApiDoc, parseReducedDocs } from './apiDoc';
import jwt from './jwt';
import { LogLevels } from './log';


const routerSuffixJs = '.route.js';
const routerSuffixTs = '.route.ts';

// Maps the first token of an export name to its HTTP method and an optional
// literal first segment. Kept identical to the historic behaviour for
// backwards compatibility (`get` → `/get`, `set` → `/set`, `star` → `{/*path}`).
const heads: { [key: string]: { method: string; seg?: string } } = {
  index: { method: 'get' },
  list: { method: 'get' },
  get: { method: 'get', seg: 'get' },
  set: { method: 'get', seg: 'set' },
  star: { method: 'get', seg: '{*path}' },
  detail: { method: 'get', seg: 'detail' },
  post: { method: 'post' },
  put: { method: 'put' },
  delete: { method: 'delete' },
};

/**
 * Turns an exported function name into an HTTP method + URL, relative to the
 * file's base URL. The first token picks the method; every following token is
 * appended as a path segment — `detail` becomes a route parameter, anything
 * else stays a literal segment. This allows arbitrary depth and interleaving
 * literal segments with params, e.g.:
 *   delete_detail_address_detail → DELETE /<base>/:id/address/:id2
 *   post_detail_orders           → POST   /<base>/:id/orders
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

  // path-to-regexp 8 needs a named wildcard; `{/*path}` (slash inside the
  // optional group) also matches the base itself, with and without a trailing
  // slash. `join` cannot produce that form, so fix it up here.
  url = url.replace('/{*path}', '{/*path}');

  return { method: head.method, url };
};

const readdirSyncRecursive = (filePath: string, allFiles: string[]) => {
  try {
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
  } catch { }
};

/**
 * ==================================================
 * Get all routes
 * ==================================================
 */

export const autoRoute = async (app: any, routepath: string, mountpoint: string, auth?: boolean): Promise<void> => {
  mountpoint = mountpoint ?? '';
  auth = auth ?? false;

  // Wildcards registered earlier swallow everything below their base, including
  // routes added by a later autoRoute() call — a public wildcard would silently
  // shadow authenticated routes. Warn instead of failing silently.
  app.wildcardPrefixes = app.wildcardPrefixes ?? [];
  const shadowedBy = (url: string): string | undefined =>
    app.wildcardPrefixes.find((p: string) => url === p || url.startsWith(`${p}/`));

  const routes: any = new Router({
    prefix: mountpoint
  });
  const files: any = [];
  let docObj: any = app.apiDocObj;

  if (app?.log?.level && app.log.level === LogLevels.all) {
    app.log.note(`\n   Auto-Install Routes: (${auth ? 'private/auth' : 'public'})\n   Path: ${routepath}\n`, false, false);
  }
  readdirSyncRecursive(routepath, files);

  for (const file of files) {
    const root = routepath;
    if (file.endsWith(routerSuffixJs) || file.endsWith(routerSuffixTs)) {


      const relfile = file.substring(root.length, 1000);

      const fileName = join(root, relfile);

      if (app.apiDoc) {
        const doc = parseFileApiDoc(fileName, auth) || {};
        docObj = mergeDeep(docObj, doc);
      }
      const reducedDocs: { [name: string]: string } = app.apiDoc ? parseReducedDocs(fileName) : {};

      // const obj = require(fileName);
      const obj = await import(fileName);
      const docsMeta: any = obj._docs || obj.default?._docs || {};

      // base URL derived from the file path: strip the .route suffix and a
      // trailing `index` segment (per file, not per export).
      let baseUrl = relfile;
      if (baseUrl.endsWith(routerSuffixJs)) {
        baseUrl = baseUrl.substring(0, baseUrl.length - routerSuffixJs.length);
      }
      if (baseUrl.endsWith(routerSuffixTs)) {
        baseUrl = baseUrl.substring(0, baseUrl.length - routerSuffixTs.length);
      }
      if ('index' === baseUrl.substr(baseUrl.length - 5)) {
        baseUrl = baseUrl.substring(0, baseUrl.length - 5);
      }

      const group = docsMeta.group || (mountpoint + baseUrl).replace(/\\/g, '/').replace(/\/+$/, '') || '/';

      // generate routes based on the exported function names
      for (const key in obj) {
        const route = routeFromExport(baseUrl, key);
        if (route) {
          if (auth) {
            routes[route.method](route.url, jwt.middleware(), obj[key]);
          } else {
            routes[route.method](route.url, obj[key]);
          }
          if (app.apiDoc) {
            autoDocEntry(docObj, group, route.method, `${mountpoint}${route.url}`, auth, docsMeta[key] ?? reducedDocs[key]);
          }
          const fullUrl = `${mountpoint}${route.url}`;
          const shadow = shadowedBy(fullUrl);
          if (shadow) {
            app?.log?.warn(`autoRoute: ${route.method.toUpperCase()} ${fullUrl} is shadowed by the wildcard route ${shadow}{/*path}${auth ? ' — its jwt auth will never run' : ''}`);
          }
          if (key === 'star') {
            app.wildcardPrefixes.push(fullUrl.replace('{/*path}', ''));
          }
          if (app?.log?.level && app.log.level === LogLevels.all) {
            app.log.note(`       ${fullUrl}   ---   ${route.method} - Function: ${key}`, false, false);
          }
        }
      }
    }
  }
  app.use(routes.routes()).use(routes.allowedMethods());
  if (app?.log?.level && app.log.level === LogLevels.all) {
    app.log.note('', false, false);
  }
  if (app.apiDoc) {
    app.apiDocObj = docObj;
  }
};
