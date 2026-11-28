# Changelog

All notable changes to this project are documented in this file.
Earlier releases are described in the [README](README.md).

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

[7.0.0]: https://github.com/sebhildebrandt/koa-micro-ts/compare/v6.0.1...v7.0.0
