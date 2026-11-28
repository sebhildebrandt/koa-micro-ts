// Optional issuer / audience checks of the jwt middleware and jwt.sign().
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Router from '@koa/router';
import jsonwebtoken from 'jsonwebtoken';
import { KoaMicro } from '../dist/index.js';

const dir = mkdtempSync(join(tmpdir(), 'kmt-claims-'));
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
writeFileSync(join(dir, 'priv.pem'), keys.privateKey);
writeFileSync(join(dir, 'pub.pem'), keys.publicKey);
const rawSign = (claims) => jsonwebtoken.sign(claims, keys.privateKey, { algorithm: 'RS256', expiresIn: 60 });

try {
  const app = new KoaMicro();
  const jwt = app.jwt({
    privateKey: join(dir, 'priv.pem'),
    publicKey: join(dir, 'pub.pem'),
    issuer: 'https://auth.example.com',
    audience: ['orders-api', 'billing-api'],
  });
  const router = new Router();
  router.get('/me', jwt.middleware(), (ctx) => { ctx.body = ctx.state.user; });
  router.get('/check', async (ctx) => { ctx.body = { ok: !!(await jwt.check(ctx))?.user }; });
  app.useRouter(router);
  const { port } = (await app.start(0, '127.0.0.1')).address();

  const get = (path, token) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path, agent: false, headers: token ? { authorization: `Bearer ${token}` } : {} }, (res) => {
      let data = '';
      res.on('data', (d) => { data += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: res.headers['content-type']?.includes('json') ? JSON.parse(data) : data }));
    }).on('error', reject);
  });

  try {
    const signed = jwt.sign({ sub: '1' });
    const payload = jsonwebtoken.decode(signed);
    assert.equal(payload.iss, 'https://auth.example.com', 'sign sets iss');
    assert.deepEqual(payload.aud, ['orders-api', 'billing-api'], 'sign sets aud');
    assert.equal((await get('/me', signed)).status, 200, 'own token accepted');

    const own = jsonwebtoken.decode(jwt.sign({ sub: '1', aud: 'orders-api', iss: 'https://auth.example.com' }));
    assert.equal(own.aud, 'orders-api', 'explicit aud in claims is kept');

    assert.equal((await get('/me', rawSign({ iss: 'https://auth.example.com', aud: 'billing-api' }))).status, 200, 'one matching audience is enough');
    assert.equal((await get('/me', rawSign({ iss: 'https://evil.example.com', aud: 'orders-api' }))).status, 401, 'wrong issuer rejected');
    assert.equal((await get('/me', rawSign({ iss: 'https://auth.example.com', aud: 'other-api' }))).status, 401, 'wrong audience rejected');
    assert.equal((await get('/me', rawSign({ aud: 'orders-api' }))).status, 401, 'missing issuer rejected');
    assert.equal((await get('/me', rawSign({ iss: 'https://auth.example.com' }))).status, 401, 'missing audience rejected');

    assert.deepEqual((await get('/check', signed)).body, { ok: true }, 'check() accepts a valid token');
    assert.deepEqual((await get('/check', rawSign({ iss: 'x', aud: 'orders-api' }))).body, { ok: false }, 'check() applies the issuer check');
  } finally {
    await app.close();
  }
  console.log('jwt issuer/audience: passed');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
