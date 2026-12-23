// Each app instance has its own JWT keys and options.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KoaMicro } from '../dist/index.js';

const dir = mkdtempSync(join(tmpdir(), 'kmt-jwt-'));
const apps = [];

const create = async (name, options) => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  writeFileSync(join(dir, `${name}.priv`), privateKey);
  writeFileSync(join(dir, `${name}.pub`), publicKey);
  const app = new KoaMicro();
  const jwt = app.jwt({ privateKey: join(dir, `${name}.priv`), publicKey: join(dir, `${name}.pub`), ...options });
  app.stats('/stats', true);
  await app.autoRoute(join(dir, 'routes'), '/api', true);
  const { port } = (await app.start(0, '127.0.0.1')).address();
  apps.push(app);
  return { token: jwt.sign({ sub: '1' }), status: async (path, token) => (await fetch(`http://127.0.0.1:${port}${path}`, { headers: { authorization: `Bearer ${token}` } })).status };
};

try {
  mkdirSync(join(dir, 'routes'));
  writeFileSync(join(dir, 'routes', 'hello.route.js'), 'exports.index = async (ctx) => { ctx.body = "hi"; };\n');
  const a = await create('a', { issuer: 'https://a.example' });
  const b = await create('b');

  for (const path of ['/api/hello', '/stats']) {
    assert.equal(await a.status(path, a.token), 200, `${path}: app a accepts its own token`);
    assert.equal(await b.status(path, b.token), 200, `${path}: app b accepts its own token`);
    assert.equal(await a.status(path, b.token), 401, `${path}: app a rejects tokens of app b`);
    assert.equal(await b.status(path, a.token), 401, `${path}: app b rejects tokens of app a`);
  }
  console.log('jwt per instance: passed');
} finally {
  for (const app of apps) { await app.close(); }
  rmSync(dir, { recursive: true, force: true });
}
