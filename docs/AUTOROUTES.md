# Auto-Routes

Directory based routing is one of the smart features of this package:

`autoRoute` allows you to just write your API endpoints and place them into a
directory structure. When calling `app.autoRoute(...directory..., mountpoint)`,
this directory will be parsed recursivly and all TypeScript files with extension
`.route.ts` are added as routes. All routes then will be mounted to the given
`mountpoint`. Your API structure then matches exactly your directory structure.
This makes writing and maintaining your API endpoints super simple.

Adding additional files in your routes directory will now automatically create
API endpoints without having to manage an additional routes file.

```
DIRECTORY-STRUCTURE                      will lead to                API-STRUCTURE

./routes                                                             /api/v1
  ├─ users                                                              ├─ /users     (get)
  │    └─ index.route.ts                                                ├─ /users/:id (get/:id)
  │       (containing get, get/:id, post, push/:id and delete/:id)      ├─ /users     (post)
  │                                                                     ├─ /users/:id (push)
  │                                                                     ├─ /users/:id (delete)
  ├─ warehouse                                                          ├─ /warehouse
  │    ├─ orders                                                        │    │
  │    │    └─ index.route.ts                                           │    ├─ /orders ...
  │    └─ products                                                      │    │
  │    │    └─ index.route.ts                                           │    └─ /products ...
  │                                                                     │
  └─ customers                                                          │
       └─ index.route.ts                                                └─ /customers ...
```

Mount all routes with this on-liner: since version 4.0 this is an async
function:

```
async app.autoRoute(path.join(__dirname, '/routes'), '/api/v1');
```

Have a look at `examples/src/example.ts` (especially line 95) and the directory
`examples/src/routes` for a full example how to call .

But how to set up the different methods (GET, PUT, DELETE, POST) and handle
query params and body data? In the following chapter you see all examples:

## Examples

First, make sure, that you place your routes inside a dedicated directory e.g.
`./routes` or `./controllers`

For each resource you may have a separate subdirectory (e.g. users, customers,
orders, ...). Inside this directory just create a `index.route.ts` file.

In all examples, we are returning a JSON object, describing the method and is
available query or body params:

### GET endpoint

Creating a simple GET route is simple:

```
exports.index = async (ctx: any, next: any) => {

  // just return, what your GET method should return ;-)
  ctx.body = {
    method: 'GET',
    message: 'simple get route - koa-micro-ts',
  }
}
```

#### Using query parameters

All query parameters are available in `ctx.query`. This get route would just
return the get query parameters back to the client:

```
exports.index = async (ctx: any, next: any) => {
  ctx.body = {
    method: 'GET',
    query: ctx.query
  }
}
```

### GET /:id endpoint

Resource detail endpoint

Instead of exporting an async `index` function, you just export a `detail`
function. Inside this function you can easily access the `id` parameter in
`ctx.params.id`:

```
exports.detail = async (ctx: any, next: any) => {
  const id = ctx.params.id;   // this is the params ID

  ctx.body = {
    method: 'GET',
    paramsId: id;
  }
}
```

if you need somthing like `GET /:id/:id` you can just create a function line
this:

```
exports.detail_detail = async (ctx: any, next: any) => {
  const id = ctx.params.id;   // this is the params ID
  const id2 = ctx.params.id2;   // this is the second params ID

  ctx.body = {
    method: 'GET',
    paramsId: id,
    paramsId2: id2
  }
}
```

You of course can do it the same for `put`, `post`, and `delete` methods.
There is **no depth limit** — every `detail` in the export name becomes the next
param: `detail` → `:id`, the second → `:id2`, the third → `:id3`, and so on.

### Wildcard routes

The token `star` becomes a wildcard segment — for **every** method, and at any
position in the export name, just like `detail`:

```
exports.star                  →  GET    /<base>{/*path}
exports.post_star             →  POST   /<base>{/*path}
exports.put_star              →  PUT    /<base>{/*path}
exports.delete_star           →  DELETE /<base>{/*path}
exports.put_detail_star       →  PUT    /<base>/:id{/*path}
exports.delete_detail_star    →  DELETE /<base>/:id{/*path}
```

A wildcard matches its base (with and without a trailing slash) and any number
of sub-segments. The matched remainder is available as `ctx.params.path` — a
string like `'pages/intro'`, or **`undefined`** when nothing follows the base:

```ts
// routes/wikis/index.route.ts
exports.star = async (ctx: any, next: any) => {
  const path = ctx.params.path ?? '';    // GET    /api/v1/wikis/pages/intro → 'pages/intro'
  ctx.body = await wiki.read(path);
};

exports.put_star = async (ctx: any, next: any) => {
  const path = ctx.params.path ?? '';    // PUT    /api/v1/wikis/pages/intro
  ctx.body = await wiki.write(path, ctx.request.body);
};

exports.delete_star = async (ctx: any, next: any) => {
  await wiki.remove(ctx.params.path ?? ''); // DELETE /api/v1/wikis/pages/intro
  ctx.status = 204;
};
```

This makes a fully path-based resource API expressible through `autoRoute`
alone — including the generated API doc and, with `auth`, the automatic
`jwt.middleware()` on every wildcard handler.

> **Security — validate `ctx.params.path` before touching the file system or a
> database.** It is raw, URL-**decoded**, attacker-controlled input: percent
> encoding is resolved *after* the router matched, so the normalization a
> browser or proxy applies to `../` does not protect you.
>
> | request | `ctx.params.path` |
> |---|---|
> | `/wikis/..%2f..%2fetc%2fpasswd` | `../../etc/passwd` |
> | `/wikis/a%2Fb` | `a/b` (extra segment boundary) |
> | `/wikis/%00x` | `\u0000x` (NUL byte) |
>
> Confine it to a root directory before use, and reject what does not resolve
> inside it:
>
> ```ts
> import { join, resolve, sep } from 'node:path';
>
> const ROOT = resolve('/srv/wiki');
>
> const safePath = (ctx: any): string => {
>   const rel = ctx.params.path ?? '';
>   const target = resolve(join(ROOT, rel));
>   if (target !== ROOT && !target.startsWith(ROOT + sep)) {
>     ctx.throw(400, 'Invalid path');
>   }
>   return target;
> };
>
> exports.star = async (ctx: any, next: any) => {
>   ctx.body = await readFile(safePath(ctx), 'utf8');
> };
> ```
>
> A NUL byte makes Node's `fs` calls throw, so it ends up as a 500 unless you
> reject `\0` explicitly for a clean 400.
>
> The same applies to keys used in a query — pass the value as a parameter, and
> validate its shape (for example `/^[\w/-]+$/`) instead of interpolating it.
> The built-in `app.static()` already confines to its root; a wildcard handler
> does not.

A second `star` in the same export name gets its own param name (`path2`,
`path3`, …), so `star_foo_star` → `/<base>{/*path}/foo{/*path2}` registers
without a name clash.

> Only tokens of the **export name** become wildcards. A `star` **directory**
> stays a literal `/star` segment (unlike `detail`, which is converted in
> directory names too), and `stars` or other names merely containing `star` are
> untouched — the match is segment-exact. So a literal `star` segment is still
> possible, just not from an export name.

A wildcard shadows everything below its base **for its own method** that is
registered after it, and registration order is not source order:

- exports of one file are registered **alphabetically**, so `post_star` is
  registered before `post_users` and swallows `POST /<base>/users`
  (`post_detail` is safe — it sorts before `post_star`)
- route files are collected in `readdirSync` order, where files and
  sub-directories are interleaved by name and the order is not guaranteed by
  Node at all — so whether `resource/index.route.ts` exporting `star` swallows
  the `GET` routes of `resource/sub/index.route.ts` depends on that order

So do not rely on ordering: put a wildcard on the deepest path that should own
it, and keep literal sibling routes on a different prefix. The warning
`autoRoute` emits for every route registered below an existing wildcard of the
same method is the reliable signal:

```
WARN | autoRoute: POST /api/users is shadowed by the wildcard route /api{/*path}
```

> **Security:** this also applies across `autoRoute()` calls. A **public**
> wildcard mounted at a prefix swallows every **authenticated** route of the
> same method mounted at that prefix afterwards — the `jwt.middleware()` of
> those routes never runs and the public handler answers instead:
>
> ```ts
> await app.autoRoute(publicRoutes, '/api/v1');        // exports.star at the base
> await app.autoRoute(privateRoutes, '/api/v1', true); // never reached → 200 without a token
> ```
>
> The same warning covers this case (log level `warn` and above). Mount
> wildcards on their own prefix, or register them after all other
> `autoRoute()` calls.

> **Changed in v6:** the generated path used to be a bare `/*` and the
> remainder was `ctx.params[0]` (an empty string when nothing followed). A bare
> `*` is rejected by path-to-regexp 8 (`@koa/router` 15) — see the v6 breaking
> changes in the [README](../README.md).

### Mixing params and literal path segments

The export name is split on `_`: the first token selects the HTTP method, every
following token is appended as a path segment. A token `detail` becomes a
param, any other token stays a **literal** segment. This lets you place ids
anywhere in the path — not only at the end:

```
exports.delete_detail_address_detail   →  DELETE /:id/address/:id2
exports.post_detail_orders             →  POST   /:id/orders
exports.index_detail_address_detail    →  GET    /:id/address/:id2
```

So a single `customers/index.route.ts` can serve
`GET /customers/:id/address/:id2` via `exports.index_detail_address_detail`,
where `ctx.params.id` is the customer and `ctx.params.id2` the address.

> Literal segments come from token names and therefore cannot contain `_`
> (it is the separator). For multi-word or `kebab-case` segments use a
> directory instead (see below).

### PUT endpoint

All other methods are as simple as GET endpoints. Just export an async function
with the proper function name matching the method: PUT and POST will also allow
accessing the alrealy parsed body in `ctx.request.body`

```
exports.put = async (ctx: any, next: any) => {

  const bodyData = ctx.request.body;    // this is your body data

  ctx.body = {
    method: 'PUT',
    bodyData: bodyData
  }
}
```

### PUT /:id endpoint

```
exports.put_detail = async (ctx: any, next: any) => {

  const id = ctx.params.id;   // this is the params ID
  const bodyData = ctx.request.body;    // this is your body data

  ctx.body = {
    method: 'PUT',
    paramsId: id,
    bodyData: bodyData
  }
}
```

### POST endpoint

```
exports.post = async (ctx: any, next: any) => {

  const bodyData = ctx.request.body;    // this is your body data

  ctx.body = {
    method: 'POST',
    bodyData: bodyData
  }
}
```

### POST /:id endpoint

```
exports.post_detail = async (ctx: any, next: any) => {

  const id = ctx.params.id;   // this is the params ID
  const bodyData = ctx.request.body;    // this is your body data

  ctx.body = {
    method: 'POST',
    paramsId: id,
    bodyData: bodyData
  }
}
```

### DELETE endpoint

```
exports.delete = async (ctx: any, next: any) => {

  ctx.body = {
    method: 'DELETE'
  }
}
```

### DELETE /:id endpoint

```
exports.delete_detail = async (ctx: any, next: any) => {

  const id = ctx.params.id;   // this is the params ID

  ctx.body = {
    method: 'DELETE',
    paramsId: id
  }
)
```

### /:id within a route

If you create a subdirectory `detail`, this will then also be interpreted as an
:id parameter

e.g.: if your directory structure is like:

```
DIRECTORY-STRUCTURE                      will lead to                API-STRUCTURE

./routes                                                             /api/v1
  └─ customers                                                          └─ /customers ...
       └─ detail                                                           └─ /:id ...
          └─ partners                                                         └─ /partners ...
              └─ index.route.ts                                                   └─ /:id2
                 (containing get/:id)
```

This is the alternative to the export-name approach above and gives the same
result: a `detail` directory becomes the next param, interleaved with the
literal directory names. The param naming is shared across both: the first
`detail` (directory or export token) is `:id`, the next `:id2`, then `:id3`, …

## Scopes

Export a `_scopes` object to require scopes from the token per route (`403`
otherwise); such routes always require a valid JWT — see [SCOPES.md](SCOPES.md).

## Schema validation

Export a `_schema` object to validate body, query and params of single routes
with zod, valibot or any other Standard Schema library — see
[VALIDATION.md](VALIDATION.md).

## Automatic API documentation

When `app.apiDoc` is set (see [APIDOC.md](APIDOC.md)), every route generated by
`autoRoute` automatically gets an entry on the API doc page — method, path,
group and auth flag are derived from the route itself, no comment block needed.

Hand-written `@api` comment blocks always win: an automatic entry is only added
if no entry with the same method and path exists yet. Paths are compared
ignoring a query suffix and trailing slashes, so `@api {get} /api/v1/resource/?query`
matches the generated `GET /api/v1/resource`.

Entries are grouped by the route file's mount path (e.g. all routes from
`resource/index.route.ts` mounted at `/api/v1` appear under `/api/v1/resource`).

### Adding descriptions

Two lightweight options, no full `@api` block required:

**1. Exported `_docs` object** — maps export names to a description string or a
detail object. Works even with `removeComments: true`:

```ts
import { ApiDocsMeta } from 'koa-micro-ts';

export const _docs: ApiDocsMeta = {
  group: 'Users',                       // optional: overrides the group label
  index: 'Returns all users',
  post: {
    description: 'Creates a user',
    successExample: 'HTTP/1.1 200 OK\n    { "id": "1" }'
  }
};

exports.index = async (ctx: any, next: any) => { /* ... */ };
exports.post = async (ctx: any, next: any) => { /* ... */ };
```

Detail objects support `description`, `paramsExample`, `successExample`,
`error` and `errorExample`.

**2. Reduced JSDoc comment** — a plain comment (no `@api` tags) directly above
the exported handler. Like full `@api` blocks, this requires
`removeComments: false` in your tsconfig:

```ts
/** Returns all users */
exports.index = async (ctx: any, next: any) => { /* ... */ };
```

If both are present for the same export, the `_docs` entry wins. For structured
parameter/response documentation keep using full `@api` blocks — they take
precedence over the automatic entry.
