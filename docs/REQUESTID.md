# Request ID

Assigns a unique id to every request, so log lines of one request (and of
calls across several services) can be correlated:

```
app.requestId();
```

For each request the middleware

- takes the id from the incoming `X-Request-Id` header, if it is valid,
- otherwise generates a new UUID (`crypto.randomUUID()`),
- stores it in `ctx.state.requestId`,
- sends it back in the `X-Request-Id` response header.

Call `app.requestId()` **before** `app.logger()` and `app.catchErrors()`. Then
every request log line and every caught error carries the id:

```
  <-- GET /api/v1/hello [3f0c6a1e-5b1d-4c84-9a5e-2f7f1f0b9c11]
  --> GET /api/v1/hello 200 3ms 12 Bytes [3f0c6a1e-5b1d-4c84-9a5e-2f7f1f0b9c11]
```

Pass the id on when your service calls other services:

```
await fetch(url, { headers: { 'X-Request-Id': ctx.state.requestId } });
```

## Options

| option | default | Comments |
| -------------- | --------------------- | ---------------------- |
| header | `X-Request-Id` | name of the request and response header |
| trustIncoming | true | accept an id sent by the client. Set to `false` if your service is reachable directly by untrusted clients and ids must always be generated server-side |

```
app.requestId({ header: 'X-Correlation-Id', trustIncoming: false });
```

## Validation

Incoming ids end up in logs and response headers, so only ids of 1 to 128
characters from `A-Z a-z 0-9 _ - . :` are accepted. Anything else is replaced
by a generated UUID.

## CORS

Browsers can only read the response header if it is exposed:

```
app.cors({ exposeHeaders: ['X-Request-Id'] });
```
