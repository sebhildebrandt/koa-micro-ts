# OpenAPI

`koa-micro-ts` can serve an [OpenAPI 3.1](https://spec.openapis.org/oas/v3.1.0)
document of your API, built from the same information as the
[API doc page](APIDOC.md). Use it with Swagger UI, Redoc, Postman, Insomnia or
client generators.

```
app.openApi = '/api/openapi.json';
app.openApiInfo = { title: 'My Service', version: '1.2.0', description: 'Optional' };

app.health();
await app.autoRoute(path.join(__dirname, 'routes'), '/api/v1');
...
await app.start(3000);
```

Like `app.apiDoc`, set `app.openApi` **before** `health()`, `stats()` and
`autoRoute()`, so their routes are collected. The document is built once in
`app.start()`. `openApi` works on its own — `app.apiDoc` is not required.

`title` and `version` default to the environment variables `APP_NAME` and
`APP_VERSION`, then to `API` and `1.0.0`.

## What goes into the document

| Source | OpenAPI |
| --- | --- |
| route method and path (`:id` → `{id}`) | path and operation |
| `_docs` / reduced comment / `@api` description | `summary` (first line), `description` |
| `@apiGroup`, otherwise the route path | `tags` |
| `@apiParam` | path parameter (if in the path), otherwise query parameter |
| `@apiBody` | JSON request body |
| `@apiParamsExample`, `@apiSuccessExample`, `@apiErrorExample` | examples, if they contain JSON; the HTTP status in the example sets the response code |
| `_schema` (`params`, `query`, `body`) | parameters and request body as JSON Schema, plus a `400` response |
| `autoRoute(..., true)` / auth routes | `bearerAuth` security and a `401` response |
| `_scopes` | `security` with the required scopes (`any` as alternatives) and a `403` response |

### Schemas from `_schema`

Validation schemas ([VALIDATION.md](VALIDATION.md)) are converted with the
[Standard JSON Schema](https://standardschema.dev) interface — zod 4.2+
supports it out of the box. They take precedence over `@apiParam` / `@apiBody`
tags. Libraries without that interface still validate, but only the tags end
up in the document.

## Swagger UI

Serve an interactive [Swagger UI](https://swagger.io/tools/swagger-ui/) for the
document (including *Try it out* and the *Authorize* button for bearer tokens):

```
npm install swagger-ui-dist
```

```
app.openApi = '/api/openapi.json';
app.swaggerUi = '/api/swagger';
```

`swagger-ui-dist` is an optional peer dependency — it is only needed if you use
`app.swaggerUi`, and `app.start()` rejects with a hint if it is missing (or if
`app.openApi` is not set). The assets are served from your service itself, not
from a CDN, and the page uses no inline scripts, so it works with the default
Content Security Policy of `app.helmet()`.

With `app.apiDocAuth = true` the OpenAPI document requires a token, which the
browser cannot send when Swagger UI loads it — enable Swagger UI only where the
document may be public (e.g. in development).

## Protecting the document

The document exposes your complete API structure. It uses the same protection
as the API doc page:

```
app.apiDocAuth = true;   // requires a valid JWT for /api/doc and /api/openapi.json
```

or only enable it in development:

```
if (app.development) {
  app.openApi = '/api/openapi.json';
}
```

## Limitations

- Wildcard routes (`star`, `{/*path}`) are not included: OpenAPI path
  parameters cannot span several segments.
- Paths that differ only in parameter names (`/users/{id}` and
  `/users/{userId}`) are identical for OpenAPI; only the first one is kept.
- Response bodies are only described by examples, not by schemas.
