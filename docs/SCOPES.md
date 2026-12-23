# Scopes

`jwt.middleware()` and `autoRoute(..., true)` only check **authentication**:
any valid token gets access to every protected route. Scopes add
**authorization** per route — what a token is allowed to do.

The granted scopes are read from the verified token, by default from the
OAuth `scope` claim (space separated string or array):

```json
{ "sub": "42", "scope": "users:read users:write" }
```

## With auto-routes

Export a `_scopes` object from the route file, keyed by the export name of the
route (like `_docs` and `_schema`):

```ts
// routes/users/index.route.ts
import type { RouteScopes } from 'koa-micro-ts';

export const _scopes: RouteScopes = {
  list: { any: ['users:read', 'admin'] },                     // one of them
  detail: ['users:read'],                                     // short for { all: [...] }
  post: { all: ['users:write'] },                             // all of them
  delete_detail: { all: ['users:write'], any: ['admin', 'owner'] }, // both conditions
};
```

| requirement | granted when the token has |
| --- | --- |
| `['a', 'b']` | `a` **and** `b` |
| `{ all: ['a', 'b'] }` | `a` **and** `b` |
| `{ any: ['a', 'b'] }` | `a` **or** `b` |
| `{ all: ['a'], any: ['b', 'c'] }` | `a` **and** (`b` **or** `c`) |

A route with `_scopes` **always** requires a valid token, even if the
directory is mounted with `autoRoute(path, mountpoint)` (no `auth` flag).
Routes without an entry are not affected.

## Order and responses

For each request: JWT check → scope check → schema validation → handler.

| case | response |
| --- | --- |
| no or invalid token | `401` |
| valid token, required scope missing | `403` |
| scopes ok, invalid input | `400` (see [VALIDATION.md](VALIDATION.md)) |

The `403` response follows [RFC 6750](https://www.rfc-editor.org/rfc/rfc6750#section-3.1):

```
HTTP/1.1 403 Forbidden
WWW-Authenticate: Bearer error="insufficient_scope", scope="users:write"

{ "status": 403, "code": "INSUFFICIENT_SCOPE", "message": "Forbidden", "description": "Missing required scope" }
```

## Errors at startup

`autoRoute()` rejects when `_scopes` is malformed, so a mistake never turns
into an unprotected route:

- a key without a matching route export (e.g. a typo like `psot`)
- an empty list (`[]`, `{ all: [] }`) or an object without `all` / `any`
- unknown keys, a string instead of an array
- scope names with whitespace, `"` or `\` (RFC 6749 scope syntax)

## Manual routers

```ts
const router = app.newRouter('/api/v1');
router.delete('/users/:id', jwt.middleware(), app.requireScopes({ any: ['admin'] }), handler);
```

`app.requireScopes()` must come **after** `jwt.middleware()`; without a
verified token it answers `401`.

## Scope claim

Some identity providers use a different claim, e.g. `scp` (Microsoft Entra).
Configure it once — dot paths and namespaced claims (e.g. Auth0) are supported:

```ts
app.jwt({ ..., scopeClaim: 'scp' });
app.jwt({ ..., scopeClaim: 'auth.scopes' });
app.jwt({ ..., scopeClaim: 'https://example.com/roles' });
```

## Issuing tokens

`koa-micro-ts` only checks scopes. Which scopes a user gets is decided where
the token is signed:

```ts
ctx.body = { token: jwt.sign({ sub: user.id, scope: 'users:read users:write' }) };
```

## OpenAPI

Scopes appear in the [OpenAPI export](OPENAPI.md) as `security` requirements:
`all` becomes one requirement with all scopes, `any` becomes alternatives, and
a `403` response is documented.
