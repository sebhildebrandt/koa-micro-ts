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
  let user;
  await jwt.middleware()({ header: { authorization: `Bearer ${token}` }, state: {} , throw: (s) => { throw new Error(String(s)); } }, async () => { user = 'ok'; });
  assert.equal(user, 'ok', 'verify works with public key only');
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log('jwt verify-only: passed');
