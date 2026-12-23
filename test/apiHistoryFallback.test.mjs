// SPA fallback: which requests get index.html and which are passed on.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KoaMicro } from '../dist/index.js';

const dir = mkdtempSync(join(tmpdir(), 'kmt-spa-'));
writeFileSync(join(dir, 'index.html'), '<html>spa</html>');

const app = new KoaMicro();
app.apiDoc = '/docs/api';
app.openApi = '/docs/openapi';
app.swaggerUi = '/docs/swagger/';
app.static(dir);
app.apiHistoryFallback({ ignore: ['/api'] });
const { port } = (await app.start(0, '127.0.0.1')).address();

const get = async (path, options = {}) => {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, { headers: { accept: 'text/html' }, ...options });
  return { status: res.status, body: await res.text() };
};
const isSpa = async (path) => (await get(path)).body === '<html>spa</html>';

try {
  assert.ok(await isSpa('/users/42'), 'client route gets index.html');
  assert.ok(await isSpa('/users?mail=a@b.de&next=/api/x'), 'query string does not affect the fallback');
  assert.equal((await get('/api/users')).status, 404, 'ignored path is passed on');
  assert.equal((await get('/missing.js')).status, 404, 'missing file is passed on');
  assert.equal((await get('/users', { headers: { accept: 'application/json' } })).status, 404, 'JSON request is passed on');
  assert.equal((await get('/users', { method: 'POST' })).status, 404, 'POST is passed on');

  assert.match((await get('/docs/api')).body, /API Documentation/, 'apiDoc page is not hidden by the fallback');
  assert.match((await get('/docs/swagger')).body, /swagger-ui/, 'Swagger UI is not hidden by the fallback');
  assert.equal(JSON.parse((await get('/docs/openapi')).body).openapi, '3.1.0', 'OpenAPI document is not hidden by the fallback');
  console.log('apiHistoryFallback: passed');
} finally {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
}
