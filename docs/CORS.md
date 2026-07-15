# CORS

The following line enable CORS for your microservce:

```
app.cors();
```

### Options

For most of the cases the default options should be fine but you can provice additional options to set specific CORS settings:

| option         | default | Comments |
| -------------- | --------------------- | ---------------------- |
| origin | `*` | String, Array or Function ... sets `Access-Control-Allow-Origin`. An array acts as an allowlist of origins; a function `(ctx) => origin` allows dynamic decisions |
| allowMethods |  ['GET', 'PUT', 'POST', 'DELETE', 'HEAD'] | Array  ... sets `Access-Control-Allow-Methods` |
| allowHeaders | `Access-Control-Request-Headers` from request | Array  ... sets `Access-Control-Allow-Headers` |
| exposeHeaders | - | Array  ... sets `Access-Control-Expose-Headers` |
| credentials | false | Boolean  ... sets `Access-Control-Allow-Credentials` |
| maxAge | 3600 (1h) | String | Number ... sets `Access-Control-Max-Age` in seconds |

### Credentials

Using `credentials: true` requires an explicitly configured `origin` (string,
allowlist array or function). Arbitrary request origins are **never** reflected
together with `Access-Control-Allow-Credentials: true` — otherwise any website
could read credentialed responses. If no explicit origin is configured, CORS
headers are simply omitted for credentialed setups:

```
app.cors({
  origin: ['https://app.example.com', 'https://admin.example.com'],
  credentials: true
});
```

So you could set options like so:

```
app.cors({
  origin: '*',
	maxAge: 3600,
	credentials: false,
	allowMethods: ['GET', 'PUT', 'POST', 'DELETE', 'HEAD', 'OPTIONS']
	allowHeaders: ['Origin', 'X-Requested-With', 'Content-Type', 'Accept', 'Authorization']
});
```
