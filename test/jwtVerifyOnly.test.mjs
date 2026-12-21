// A service that only verifies tokens needs no private key.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import jsonwebtoken from 'jsonwebtoken';
import { KoaMicro } from '../dist/index.js';

const dir = mkdtempSync(join(tmpdir(), 'kmt-verify-only-'));
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
writeFileSync(join(dir, 'pub.pem'), keys.publicKey);

try {
  const app = new KoaMicro();
  assert.throws(() => app.jwt({ publicKey: join(dir, 'pub.pem'), privateKey: join(dir, 'missing.pem') }), /ENOENT/, 'explicit missing private key throws');

  const jwt = app.jwt({ publicKey: join(dir, 'pub.pem'), privateKey: undefined });
  assert.throws(() => jwt.sign({ sub: 'x' }), /no privateKey configured/, 'sign without private key throws');

  const token = jsonwebtoken.sign({ sub: 'x' }, keys.privateKey, { algorithm: 'RS256', expiresIn: 60 });
  const run = async (authorization) => {
    const ctx = { header: authorization ? { authorization } : {}, state: {}, throw: (status) => { throw Object.assign(new Error('http'), { status }); } };
    try {
      await jwt.middleware()(ctx, async () => {});
      return ctx.state.user?.sub;
    } catch (err) {
      return err.status;
    }
  };
  assert.equal(await run(`Bearer ${token}`), 'x', 'verify works with public key only');
  assert.equal(await run(undefined), 401, 'missing header');
  assert.equal(await run(`Basic ${token}`), 401, 'non-bearer scheme');
  assert.equal(await run(`Bearer ${token} extra`), 401, 'bad header format');
  assert.equal(await run('Bearer not.a.token'), 401, 'invalid token');
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log('jwt verify-only: passed');
