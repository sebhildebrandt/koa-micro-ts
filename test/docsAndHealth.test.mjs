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
    const jwt = app.jwt({ publicKey: join(dir, 'key.pub'), privateKey: join(dir, 'key.priv') });
    let isReady = async () => true;
    app.health({ name: 'svc', isReady: () => isReady() });
    const { port } = (await app.start(0, '127.0.0.1')).address();
    const get = (path, headers = {}) => fetch(`http://127.0.0.1:${port}${path}`, { headers });
    try {
      assert.equal((await get('/docs')).status, auth ? 401 : 200, `apiDoc without token, auth ${auth}`);
      const page = await get('/docs', { authorization: `Bearer ${jwt.sign({ sub: '1' })}` });
      assert.equal(page.status, 200, 'apiDoc with token');
      assert.match(await page.text(), /Readiness endpoint/, 'page lists the health endpoints');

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
