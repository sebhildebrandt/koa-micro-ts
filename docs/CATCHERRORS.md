# Catch Errors

`koa-micro-ts` comes with a `catchErrors` functionality to catch all uncatched errors and provide proper information back to the client. To enable this functionality you only need to call this before adding any route:

```
app.catchErrors()
```

In case of an uncatched error, the server responds with this JSON object (sample output):

```
{
  "status":500,
  "code":"CODE_0001",
  "message":"FORCED ERROR",
  "description":"Error Description"
}
```

If logging is enabled, this message is also logged as a `logLevel.error` [LOGGER.md](LOGGER.md)

### Production behavior

For server errors (status 5xx) the response body only contains a generic
`Internal Server Error` message unless the app runs in development mode
(`app.development`) or the error explicitly sets `expose: true` (Koa
convention, e.g. via `ctx.throw`). Client errors (4xx) are returned unchanged.

Server errors are also emitted as Koa `error` event. Without a listener Koa
prints the stack trace to STDERR, even if logging is not enabled (except for
errors with `expose: true`). Use `app.on('error', (err, ctx) => { ... })` to
handle it yourself or `app.silent = true` to turn the output off.
