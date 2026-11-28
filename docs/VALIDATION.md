# Schema Validation

Request body, query and route params can be validated with any library that
implements [Standard Schema](https://standardschema.dev) — e.g. zod (>= 3.24),
valibot or arktype. `koa-micro-ts` has no dependency on any of them; install
the one you like.

## With auto-routes

Export a `_schema` object from the route file, keyed by the export name of the
route (like `_docs`). Each entry may define `body`, `query` and/or `params`:

```ts
// routes/users/index.route.ts
import { z } from 'zod';
import type { RouteSchemas } from 'koa-micro-ts';

export const _schema: RouteSchemas = {
  post: {
    body: z.object({ name: z.string().min(1), age: z.coerce.number().int().min(0) }),
  },
  detail: {
    params: z.object({ id: z.string().uuid() }),
    query: z.object({ expand: z.enum(['orders']).optional() }),
  },
};

export const post = async (ctx: any) => {
  const { body } = ctx.state.validated;   // { name: string, age: number }
  ...
};

export const detail = async (ctx: any) => {
  const { params, query } = ctx.state.validated;
  ...
};
```

- Validation runs **after** the JWT check of authenticated routes, so
  unauthenticated requests still get `401`.
- Only routes with an entry in `_schema` are validated.
- `body` requires `app.bodyParser()` to be enabled.

## Validated values

The validated (and possibly transformed or coerced) values are available in
`ctx.state.validated` as `{ body, query, params }` — only the parts that have a
schema. The original `ctx.request.body`, `ctx.query` and `ctx.params` stay
unchanged.

## Error response

If validation fails, the handler is not called and the response is `400`:

```json
{
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "Validation failed",
  "description": "",
  "issues": [
    { "path": "body.age", "message": "Too small: expected number to be >=0" },
    { "path": "params.id", "message": "Invalid UUID" }
  ]
}
```

All parts are validated, so all issues are reported at once. The messages come
from your schema library.

## Errors at startup

`autoRoute()` rejects when a route file contains an invalid `_schema`, so
mistakes do not silently disable validation:

- a `_schema` key without a matching route export (e.g. a typo like `psot`)
- a part other than `body`, `query` or `params`
- a value that is not a Standard Schema

## Manual routers

`app.validate(schema)` returns the same middleware for routers created with
`app.newRouter()`:

```ts
const router = app.newRouter('/api/v1');
router.post('/login', app.validate({ body: z.object({ user: z.string(), password: z.string() }) }), async (ctx) => {
  const { user, password } = ctx.state.validated.body;
  ...
});
app.useRouter(router);
```
