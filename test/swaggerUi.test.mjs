// Swagger UI page for the OpenAPI document, served from the optional swagger-ui-dist package.
import assert from 'node:assert/strict';
import http from 'node:http';
import { KoaMicro } from '../dist/index.js';

const app = new KoaMicro();
app.helmet();
app.openApi = '/api/openapi.json';
app.openApiInfo = { title: 'Test <API>' };
app.swaggerUi = '/api/swagger';
app.health();
const { port } = (await app.start(0, '127.0.0.1')).address();

const get = (path) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path, agent: false }, (res) => {
    const chunks = [];
    res.on('data', (d) => chunks.push(d));
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
  }).on('error', reject);
});

try {
  const page = await get('/api/swagger');
  assert.equal(page.status, 200, 'page served');
  assert.match(page.headers['content-type'], /text\/html/, 'html');
  assert.match(page.body, /<title>Test &lt;API&gt;<\/title>/, 'title escaped');
  assert.doesNotMatch(page.body, /<script>(?!<)/, 'no inline script (CSP script-src self)');
  assert.match(page.headers['content-security-policy'], /script-src 'self'/, 'helmet CSP active');

  const init = await get('/api/swagger/init.js');
  assert.match(init.body, /"url":"\/api\/openapi\.json"/, 'init points to the spec');

  const bundle = await get('/api/swagger/swagger-ui-bundle.js');
  assert.equal(bundle.status, 200, 'bundle served');
  assert.match(bundle.headers['content-type'], /javascript/, 'bundle type');
  assert.ok(bundle.body.length > 100000, 'bundle content');
  assert.match((await get('/api/swagger/swagger-ui.css')).headers['content-type'], /text\/css/, 'css served');

  assert.equal((await get('/api/swagger/package.json')).status, 404, 'files outside the allowlist are not served');
  assert.equal((await get('/api/swagger/..%2Fpackage.json')).status, 404, 'no traversal');
  assert.equal((await get('/api/openapi.json')).status, 200, 'spec reachable for the page');
} finally {
  await app.close();
}

const missing = new KoaMicro();
missing.swaggerUi = '/docs';
await assert.rejects(missing.start(0, '127.0.0.1'), /requires app\.openApi/, 'swaggerUi without openApi fails at start');

console.log('swaggerUi: passed');
