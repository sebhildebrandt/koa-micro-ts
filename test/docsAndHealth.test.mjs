// Served apiDoc page (public and protected) and the health endpoints.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KoaMicro } from '../dist/index.js';

const dir = mkdtempSync(join(tmpdir(), 'kmt-docs-'));
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
writeFileSync(join(dir, 'key.priv'), privateKey);
writeFileSync(join(dir, 'key.pub'), publicKey);

try {
  for (const auth of [false, true]) {
    const app = new KoaMicro();
    app.silent = true;
    app.apiDoc = '/docs';
    app.apiDocAuth = auth;
    app.openApi = '/openapi.json';
    const jwt = app.jwt({ publicKey: join(dir, 'key.pub'), privateKey: join(dir, 'key.priv') });
    let isReady = async () => true;
    app.health({ name: 'svc', isReady: () => isReady() });
    app.stats('/stats', auth);
    const { port } = (await app.start(0, '127.0.0.1')).address();
    const get = (path, headers = {}) => fetch(`http://127.0.0.1:${port}${path}`, { headers });
    try {
      assert.equal((await get('/docs')).status, auth ? 401 : 200, `apiDoc without token, auth ${auth}`);
      const page = await get('/docs', { authorization: `Bearer ${jwt.sign({ sub: '1' })}` });
      assert.equal(page.status, 200, 'apiDoc with token');
      assert.match(await page.text(), /Readiness endpoint/, 'page lists the health endpoints');

      assert.equal((await get('/openapi.json')).status, auth ? 401 : 200, `openApi without token, auth ${auth}`);
      assert.equal((await get('/stats')).status, auth ? 401 : 200, `stats without token, auth ${auth}`);
      const { paths } = await (await get('/openapi.json', { authorization: `Bearer ${jwt.sign({ sub: '1' })}` })).json();
      const example = (path, status) => paths[path].get.responses[status].content?.['application/json'].example;
      assert.equal(example('/live', 200)?.status, 'up', 'liveness example');
      assert.equal(example('/ready', 200)?.status, 'ready', 'readiness example');
      assert.equal(example('/ready', 503)?.status, 'not ready', 'not ready example');
      assert.equal(example('/stats', 200)?.stats.totalRequests, 7, 'stats example');

      const live = await get('/live');
      assert.equal(live.status, 200, 'live');
      assert.equal((await live.json()).name, 'svc', 'service name');
      assert.equal((await get('/ready')).status, 200, 'ready');
      isReady = async () => false;
      assert.equal((await get('/ready')).status, 503, 'not ready');
      isReady = async () => { throw new Error('db down'); };
      assert.equal((await get('/ready')).status, 503, 'failing check means not ready');
    } finally {
      await app.close();
    }
  }
  console.log('docs page and health: passed');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
