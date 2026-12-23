# JSON Web Tokens (JWT)

## How to use

First, make sure, you created keys for JWT (see section **Certificate Creation**).

In your app you then need toinitialize your JWT function:

```
import { join } from 'path';

const jwt = app.jwt({
  algorithm: 'RS256',
  expires: 43200, // in seconds. Default: 12h
  privateKey: join(__dirname, '/rs256.priv'),
  publicKey: join(__dirname, '/rs256.pub')
})
```

This returns the JWT object that can be used to work with JSON Web Tokens:

## Securing route with JWT

```
router.get('/sample', jwt.middleware(), (ctx, next) => {
  ctx.body = 'JWT protected route';
});
```

Inside a protected handler the **verified** token payload is available as
`ctx.jwt` and `ctx.state.user`. Unverified tokens never reach the handler and
are never exposed.

Note: calling `app.jwt()` again reloads the keys, so a second call with new
key paths takes effect. Use absolute key paths (e.g. via `join(__dirname, ...)`) —
relative paths depend on the process working directory.

Keys and options belong to the app instance: with several `KoaMicro` instances
in one process, call `jwt()` on each of them.

## Verify-only services

A service that only verifies tokens (issued by another service) needs only the
public key:

```
const jwt = app.jwt({
  publicKey: join(__dirname, '/rs256.pub')
});
```

`jwt.middleware()` and `jwt.check()` work as usual; `jwt.sign()` throws
`jwt.sign: no privateKey configured`. An explicitly configured `privateKey`
that cannot be read still makes `app.jwt()` throw.

## Use auto-route with JWT

To protect all directory based auto-generated routes from path `/controllers/protected`, call `autoRoute()` like this:

```
autoRoute(app, './controllers/protected', '/api', true);
```

This pickes up the previous generated `jwt` in when creating the routes. **ATTENTION** JWT initialization must come before you add a protected route.

## Options

```
const config: any = {
  algorithm: 'RS256',
  expires: 43200, // in seconds. Default: 12h
  privateKey: 'rs256.priv',
  publicKey: 'rs256.pub',
  scopeClaim: 'scope' // token claim with the granted scopes, see SCOPES.md
};
```

Tokens are always verified with the configured `publicKey`. Since version 7 a
`ctx.state.secret` set by another middleware is ignored.

## Issuer and audience

By default every token signed with your key is accepted — also one that was
issued for a different service sharing that key. Set `issuer` and/or
`audience` to bind tokens to your service:

```
const jwt = app.jwt({
  privateKey: join(__dirname, '/rs256.priv'),
  publicKey: join(__dirname, '/rs256.pub'),
  issuer: 'https://auth.example.com',
  audience: 'orders-api',            // or ['orders-api', 'billing-api']
});
```

- `jwt.middleware()` and `jwt.check()` reject tokens whose `iss` differs or
  whose `aud` does not contain one of the configured audiences (`401`).
- `jwt.sign()` adds `iss` and `aud` automatically, unless the claims already
  contain them.

## Scopes per route

To restrict routes to tokens with certain scopes (e.g. `users:write`), see
[SCOPES.md](SCOPES.md).

## Certificate Creation

#### RS256

```
openssl genrsa -out rs256.priv 2048
openssl rsa -in rs256.priv -pubout -out rs256.pub

openssl req -x509 -new -key rs256.priv -out rs256.cert -subj "/CN=unused"
```

#### ES256

```
openssl ecparam -genkey -name prime256v1 -noout -out es256.priv
openssl ec -in es256.priv -pubout -out es256.pub

openssl req -x509 -new -key es256.priv -out es256.cert -subj "/CN=unused"
```

#### ES512

```
openssl ecparam -genkey -name secp521r1 -noout -out ec512.priv
openssl ec -in ec512.priv -pubout -out ec512.pub

openssl req -x509 -new -key ec512.priv -out ec512.cert -subj "/CN=unused"
```

## Providing JWT to client

#### Example Login, create payload and sign token

In your server app, you just export the initialized `jwt`-object. Your last couple of lines in the server.ts could look like so:

```
export {
    app,
    conf,
    jwt
};
```

This is an example login route that could be picked up by `autoRoutes()` ... see also [AUTOROUTES.md](AUTOROUTES.md)
```
import { jwt } from '../server';

exports.post = async (ctx: any, next: any) => {

  try {
    if (ctx.request?.type && ctx.request.type === 'application/json') {
      const body = ctx.request.body;
      const username = typeof body.username === 'string' ? body.username : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (username === 'root' && password === '1234') {

        // Payload provided to client
        const claim = {
          userId: 1,
          userName: 'root',
          userFirstname: 'Obi-Wan',
          userLastname: 'Kenobi'
        };
        const expiresIn = 15 * 86400; // 15 Days

        // Sign token
        ctx.body = { 'token': jwt.sign(claim, expiresIn) };
      } else {
          ctx.status = 401;
          ctx.body = { error: 401, description: 'wrong username or password!' };
      }
    } else {
      ctx.status = 400;
      ctx.body = { error: 400, description: 'bad request' };
    }
  } catch (err) {
    ctx.status = 401;
    ctx.body = { error: 401, description: 'wrong username or password!' };
  }
};
```

User name and passworts can of yourse been retreived from your DB. The client then can store thhhe token and use it in every sent header.
