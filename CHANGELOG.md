# Changelog

All notable changes to this project are documented in this file.
Releases before 5.0.0 are described in the [README](README.md).

## [7.2.1] - 2026-12-23

### Changed

- `catchErrors()` emits the Koa `error` event for 5xx errors: the stack trace is
  printed to STDERR (or passed to your `app.on('error')` listener). Before,
  these errors were lost if logging was not enabled.
- `parseArgs()` converts a value to a number only if nothing gets lost: `01234`,
  `0x10`, `1.10`, `1e3` and very long ids stay strings.

### Fixed

- Validators no longer throw for values of the wrong type (e.g. a missing
  request field or an object): checks such as `isUrl`, `isInt`, `isUUID` or
  `len` fail, `sanitize` and the `strip` functions return an empty string.
- `isInt`, `isHex`, `isNumber`, `min`, `max`, `isDate`, `isAfter`, `isBefore`
  and `regex` reject arrays such as `['5']`; before, they were converted to a
  string. `regex` also rejects `undefined`, `null` and booleans.
- `validators.len()` rejects objects with a `length` field.
- `validators.isDivisibleBy()` returns `false` for values that are not a number
  and for the divisor `0`.
- `validators.min()`, `max()` and `isDivisibleBy()` read hex values correctly;
  before, `max('0xFFFF', 100)` passed.
- `--development=false`, `--dev false` and `DEVELOPMENT=false` (also `0`) turn the
  development mode off; before, any value turned it on.
- `catchErrors()` keeps the headers of an error, e.g.
  `ctx.throw(429, 'slow down', { headers: { 'Retry-After': '5' } })`.
- `parseArgs()` no longer cuts off `key=value` at a second `=`.
- `apiHistoryFallback()` no longer hides an `openApi` path without file extension.
- `@types/jsonwebtoken` is a dependency: the published types need it, projects
  with `skipLibCheck: false` did not compile.
- `scopeClaim` supports claim names that contain dots, e.g.
  `https://example.com/roles`.
- `validators.isDecimal()` rejects values without a digit such as `.` or `e5`.
- The OpenAPI document contains the examples of the health and stats endpoints.

## [7.2.0] - 2026-12-23

### Changed

- **JWT** keys and options belong to the app instance. With several `KoaMicro`
  instances in one process, call `app.jwt()` on each of them; before, the last
  call replaced the keys of all instances.
- **Validators** are stricter: `isInt`, `min`, `max`, `isAfter` and `isBefore`
  return `false` for invalid input (e.g. `12abc`), `isInt` also for `4.0`.
  `isIP` uses `node:net` and rejects values such as `12:30` or `010.0.0.1`.
- `logFileMaxSize` accepts upper case suffixes (`10M`, `10MB`); invalid values
  throw at startup.
- `autoRoute()` throws if a directory or file below the route path cannot be
  read, instead of skipping it.
- `app.start()` works again after `app.close()`; closing twice no longer rejects.

### Fixed

- Logger: a log file that cannot be written or rotated no longer breaks
  requests; lines go to STDERR until the file is available again.
- `apiHistoryFallback()` no longer hides the `apiDoc` and Swagger UI pages and
  ignores the query string.
- `stats()` counts requests that end with a thrown error.
- `static()` no longer modifies the options object passed in.
- `cors()` headers are kept on error responses.
- API doc page shows path and body parameters together; apidoc comments are
  parsed with any line ending and incomplete `@apiParam` tags are skipped.
- `catchErrors()` returns the JSON error body when `undefined` is thrown.

### Security

- `strip`, `stripTags` and `stripScripts` run in linear time (ReDoS).
- Control characters are removed from logged error messages (log forging).
- koa 3.3.1 (host header validation bypass).

## [7.1.0] - 2026-12-21

- Code audit fixes: ReDoS in `isUrl`/`stripTags`, nested tag bypass in `stripScripts`, log rotation data loss and crash, `--key=value` args, `autoRoute` on missing directory, verify-only JWT setup, faster file logging.

## [7.0.0] - 2026-11-28

Version 7 adds request validation, OpenAPI export with Swagger UI, scope-based
authorization, JWT issuer/audience checks and request ids, fixes graceful shutdown and route ordering, and modernizes the
API (promise-based `start()` / `close()`, typed options, Node 20).

### Breaking changes

- **Node.js 20** or later is required.
- **`app.start(port, host?)`** returns a `Promise<http.Server>`. It resolves once
  the server is listening and rejects on listen errors (e.g. `EADDRINUSE`,
  invalid port). Calling `start()` again while running rejects. `start(0)` now
  binds a free port instead of falling back to `3000`.
- **`app.close()`** returns a `Promise<void>`.
- **Typed options** instead of `any`: `CorsOptions`, `JwtOptions`,
  `HealthOptions`, `ShutdownOptions`, `Args` (all exported). Code passing
  invalid option values may no longer compile; `app.args` values are
  `string | number | boolean` and need narrowing.
- **JWT:** the middleware always verifies with the configured public key. A
  `ctx.state.secret` set by another middleware is no longer used.
- **Auto-route order:** routes of one `autoRoute()` call are registered by
  specificity (literal segments before params before wildcards) instead of
  file and alphabetical export order. `/users/me` and `/users/get` are no
  longer swallowed by `/users/:id`.
- **Auto-route base paths** have no trailing slash: `users/index.route.ts`
  answers `/users` and `/users/` (before only `/users/`). Only a whole `index`
  segment is stripped (`reindex.route.ts` → `/reindex`, before `/re`).
- `app.stats()` keeps its counters per app instance instead of one global store.

Migration:

```ts
// before
app.start(3000);

// after
const server = await app.start(3000);
// ...
await app.close();
```

### Added

- **Schema validation** for auto-routes: export `_schema` with `body`, `query`
  and/or `params` per route; works with zod, valibot, arktype and any other
  [Standard Schema](https://standardschema.dev) library without adding a
  dependency. Validated values are in `ctx.state.validated`; invalid input
  gets `400` with `issues`. `app.validate(schema)` for manual routers.
  See [VALIDATION.md](docs/VALIDATION.md).
- **Scopes per route**: export `_scopes` with `all` / `any` requirements;
  missing scopes get `403` with an RFC 6750 `WWW-Authenticate` challenge.
  Routes with `_scopes` always require a valid JWT. `app.requireScopes()` for
  manual routers, `scopeClaim` option for other claim names (e.g. `scp`).
  See [SCOPES.md](docs/SCOPES.md).
- **OpenAPI 3.1 export** with `app.openApi = '/api/openapi.json'`, built from
  the API doc entries; `_schema` schemas become parameters and request bodies,
  `_scopes` become security requirements. Protected by `apiDocAuth`.
  See [OPENAPI.md](docs/OPENAPI.md).
- **Swagger UI** with `app.swaggerUi = '/api/swagger'` for the OpenAPI
  document. Assets come from the optional peer dependency `swagger-ui-dist`
  and are served locally, compatible with the CSP of `app.helmet()`.
- **JWT issuer / audience** checks: `app.jwt({ issuer, audience })` rejects
  tokens of other issuers or audiences; `jwt.sign()` adds `iss` and `aud`.
  See [JWT.md](docs/JWT.md).
- **Request ids** with `app.requestId()`: accepts a valid incoming
  `X-Request-Id` or generates a UUID, exposes it in `ctx.state.requestId` and
  the response header, and adds it to request and error logs.
  See [REQUESTID.md](docs/REQUESTID.md).
- `/ready` answers `503` as soon as a graceful shutdown starts, so load
  balancers stop routing to the instance before connections are closed.
- Example route with zod validation (`examples/src/routes/users.route.ts`) and
  OpenAPI export in the example app.

### Fixed

- **Graceful shutdown** now attaches to the HTTP server instead of the Koa app:
  in-flight requests are tracked and the shutdown no longer waits for its
  timeout. It is wired only once, and a failing `preShutdown` restores
  readiness.
- `start()` no longer keeps a server that failed to listen.
- `autoRoute()` resolves relative paths against the working directory and
  imports route files via file URLs (Windows drive paths); generated URLs use
  `/` on Windows.
- `cors()` no longer mutates the options object passed in.
- `npm run dev` works again (`node --watch`, plus `npm run dev:build`).

### Security

- Scope-based authorization fails closed: malformed `_scopes` (typos, empty
  lists, invalid scope names) stop `autoRoute()` at startup.
- Malformed `_schema` definitions stop `autoRoute()` at startup instead of
  silently skipping validation.
- Incoming request ids are only accepted if they are 1–128 characters of
  `A-Z a-z 0-9 _ - . :`.
- Removed the `ctx.state.secret` override of the JWT verification key.
- Dependency updates: koa 3.3, @koa/router 15.7.1, http-graceful-shutdown
  4.0.1.

### Deprecated

- `validators.isPassword` (too restrictive for real passwords).

### Internal

- GitHub Actions CI: lint, tests, example build and `npm audit` on Node 20,
  22 and 24.
- `dist/` is no longer tracked in git (built on `prepare`).

## [6.0.1] - 2026-09-12

### Changed

- `star` is a regular export-name token like `detail`: wildcards work for
  every method and at any position (`post_star`, `put_detail_star`,
  `delete_star`, …). Further wildcards in one route are named `path2`, `path3`, …
  A `star` directory still maps to a literal `/star` segment.

### Fixed

- The shadowing warning only considers wildcards of the same method in the
  last segment.

## [6.0.0] - 2026-09-12

### Breaking changes

- Wildcard routes (`exports.star`) generate a named wildcard `{/*path}`
  instead of a bare `/*`, which path-to-regexp 8 (`@koa/router` 15) rejects
  on route registration. The route also matches its base path.
- The matched rest is in `ctx.params.path` instead of `ctx.params[0]` and is
  `undefined` when nothing follows the base. Manual routes need the same
  change: `router.get('/files{/*path}', ...)` instead of `'/files/*'`.

### Added

- `autoRoute()` logs a warning when a route is registered below an already
  registered wildcard. Such a route is never reached, so a public wildcard
  would silently skip the `jwt.middleware()` of later authenticated routes.

## [5.2.1] - 2026-09-11

### Fixed

- `bodyParser()`, `logger()`, `apiHistoryFallback()` and `gracefulShutdown()`
  use the instance they are called on instead of the exported singleton.
- Typings: removed the empty `KoaMicro` namespace merge.

## [5.2.0] - 2026-07-17

### Added

- Automatic API doc entries for all `autoRoute` endpoints (method, path,
  group, auth flag). Hand-written `@api` blocks still win. Descriptions via an
  exported `_docs` object (`ApiDocsMeta`) or a short JSDoc comment above the
  handler. See [APIDOC.md](docs/APIDOC.md).

### Internal

- Linting with Biome instead of ESLint (`npm run lint`).
- Dependency updates: @koa/router 15.7, http-graceful-shutdown 4.

## [5.1.0] - 2026-07-15

Version bump only, no functional changes.

## [5.0.0] - 2026-07-15

Security-hardening release based on a full security audit. See the
[README](README.md#version-5---breaking-changes) for the upgrade path.

### Breaking changes

- **Node.js 18** or later is required; moves to koa 3, @koa/router 15,
  koa-body 8 and koa-helmet 9.
- **CORS:** default `credentials` is `false`, default `origin` is `*` instead
  of reflecting the request origin. `credentials: true` requires an explicit
  `origin`. `origin` also accepts an allowlist array or a function.
- **`catchErrors()`:** 5xx responses only contain `Internal Server Error` in
  production unless the error sets `expose: true`.
- **JWT:** `ctx.jwt` contains only the verified payload, also available as
  `ctx.state.user`.
- **`apiHistoryFallback()`:** requests accepting `text/html` or `*/*` get the
  fallback (before both were required).
- **Request stats:** `pathCounts` is capped at 1000 paths, further paths are
  counted under `(other)`.

### Added

- Auto-route export names support interleaved params at any depth
  (e.g. `detail_comments_detail` → `/:id/comments/:id2`).
- Assert-based test suite (`npm test`).

### Security

- The API doc page is HTML-escaped.
- Request stats can no longer grow memory unbounded.

### Deprecated

- `validators.sanitize()` and `validators.stripAll()`: not a reliable defense
  against injection.

[7.0.0]: https://github.com/sebhildebrandt/koa-micro-ts/compare/v6.0.1...v7.0.0
[6.0.1]: https://github.com/sebhildebrandt/koa-micro-ts/compare/v6.0.0...v6.0.1
[6.0.0]: https://github.com/sebhildebrandt/koa-micro-ts/compare/v5.2.1...v6.0.0
[5.2.1]: https://github.com/sebhildebrandt/koa-micro-ts/compare/v5.2.0...v5.2.1
[5.2.0]: https://github.com/sebhildebrandt/koa-micro-ts/compare/v5.1.0...v5.2.0
[5.1.0]: https://github.com/sebhildebrandt/koa-micro-ts/compare/v5.0.0...v5.1.0
[5.0.0]: https://github.com/sebhildebrandt/koa-micro-ts/compare/v4.1.1...v5.0.0
