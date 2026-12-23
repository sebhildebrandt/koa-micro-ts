// CORS: allowlist handling and the credentials guard (src/cors.ts).
import assert from 'node:assert/strict';
import { KoaMicro } from '../dist/index.js';

const serve = async (options) => {
  const app = new KoaMicro();
  app.cors(options);
  app.use((ctx) => { ctx.body = 'ok'; });
  const { port } = (await app.start(0, '127.0.0.1')).address();
  return { app, url: `http://127.0.0.1:${port}/` };
};

const get = (url, origin, method = 'GET') => fetch(url, { method, headers: { Origin: origin } });

{
  const { app, url } = await serve({ origin: ['https://a.example'], credentials: true });
  try {
    const allowed = await get(url, 'https://a.example');
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://a.example', 'allowlisted origin reflected');
    assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true', 'credentials header set');
    assert.match(allowed.headers.get('vary') ?? '', /Origin/, 'Vary: Origin');

    const other = await get(url, 'https://evil.example');
    assert.equal(other.headers.get('access-control-allow-origin'), null, 'unknown origin gets no CORS header');
    assert.equal(other.headers.get('access-control-allow-credentials'), null, 'unknown origin gets no credentials');

    const preflight = await get(url, 'https://a.example', 'OPTIONS');
    assert.equal(preflight.status, 204, 'preflight answered with 204');
  } finally {
    await app.close();
  }
}

{
  // credentials must never be combined with a wildcard or a reflected origin
  for (const origin of [undefined, '*', () => '*']) {
    const { app, url } = await serve({ origin, credentials: true });
    try {
      const res = await get(url, 'https://evil.example');
      assert.equal(res.headers.get('access-control-allow-origin'), null, 'no wildcard with credentials');
      assert.equal(res.headers.get('access-control-allow-credentials'), null, 'no credentials with wildcard');
    } finally {
      await app.close();
    }
  }
}

{
  const { app, url } = await serve({});
  try {
    const res = await get(url, 'https://any.example');
    assert.equal(res.headers.get('access-control-allow-origin'), '*', 'default origin is *');
    assert.equal(res.headers.get('access-control-allow-credentials'), null, 'default without credentials');
  } finally {
    await app.close();
  }
}

{
  // errors keep their CORS headers, otherwise browsers report a CORS failure instead of the status
  const app = new KoaMicro();
  app.silent = true;
  app.cors({ origin: ['https://a.example'], credentials: true });
  app.use((ctx) => { ctx.throw(401, 'no token', { headers: { 'WWW-Authenticate': 'Bearer' } }); });
  const { port } = (await app.start(0, '127.0.0.1')).address();
  try {
    const res = await get(`http://127.0.0.1:${port}/`, 'https://a.example');
    assert.equal(res.status, 401, 'status of the thrown error');
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://a.example', 'CORS origin kept on errors');
    assert.equal(res.headers.get('access-control-allow-credentials'), 'true', 'CORS credentials kept on errors');
    assert.match(res.headers.get('vary') ?? '', /Origin/, 'Vary kept on errors');
    assert.equal(res.headers.get('www-authenticate'), 'Bearer', 'headers of the error kept');
  } finally {
    await app.close();
  }
}

console.log('cors: passed');
