# Request Stats

The following line enable request stats for your microservce:

```
app.stats();
```

### Options

As an option you can ptovide a specifiv path where the miroservice provides back
the stats object. The default path is `/stats`

So you could set options like so:

```
app.stats('/api/stats');
```

### Protecting the stats endpoint

The stats endpoint exposes internal paths and traffic patterns. To require a
valid JWT (needs `app.jwt()` to be initialized first), pass `true` as second
parameter:

```
app.stats('/api/stats', true);
```

Path counting is capped at 1000 distinct paths; further paths are aggregated
under `(other)` so random request paths cannot grow memory unbounded.
