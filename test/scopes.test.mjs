// Scopes per route: _scopes in autoRoute files, app.requireScopes() and the OpenAPI mapping.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Router from '@koa/router';
import jsonwebtoken from 'jsonwebtoken';
import { KoaMicro } from '../dist/index.js';

const pem = () => generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const dir = mkdtempSync(join(tmpdir(), 'kmt-scopes-'));
const keys = pem();
const attacker = pem();
writeFileSync(join(dir, 'priv.pem'), keys.privateKey);
writeFileSync(join(dir, 'pub.pem'), keys.publicKey);

const req = (port, method, path, { token, body } = {}) => new Promise((resolve, reject) => {
  const headers = { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) };
  const r = http.request({ host: '127.0.0.1', port, path, method, headers, agent: false }, (res) => {
    let data = '';
    res.on('data', (d) => { data += d; });
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: res.headers['content-type']?.includes('json') ? JSON.parse(data) : data }));
  });
  r.on('error', reject);
  r.end(body === undefined ? undefined : JSON.stringify(body));
});

const routes = (sub, src) => {
  const d = mkdtempSync(join(dir, `${sub}-`));
  writeFileSync(join(d, 'users.route.js'), src);
  writeFileSync(join(d, 'open.route.js'), 'exports.index = async (ctx) => { ctx.body = "ok"; };');
  return d;
};

try {
  const app = new KoaMicro();
  const jwt = app.jwt({ privateKey: join(dir, 'priv.pem'), publicKey: join(dir, 'pub.pem') });
  const token = (claims) => jwt.sign(claims, 60);
  app.bodyParser({});
  app.openApi = '/openapi.json';
  // public autoRoute directory: _scopes must still enforce a verified token
  await app.autoRoute(routes('pub', `
const ok = async (ctx) => { ctx.body = 'ok'; };
const nameBody = { '~standard': { version: 1, vendor: 't', validate: (v) => v?.name ? { value: v } : { issues: [{ message: 'name required' }] } } };
exports.list = ok; exports.detail = ok; exports.post = ok; exports.delete_detail = ok;
exports._scopes = {
  list: { any: ['users:read', 'admin'] },
  detail: ['users:read'],
  post: { all: ['users:write'] },
  delete_detail: { all: ['users:write'], any: ['admin', 'owner'] },
};
exports._schema = { post: { body: nameBody } };
`), '/api');

  const router = new Router();
  router.get('/manual', app.requireScopes(['users:read']), (ctx) => { ctx.body = 'ok'; });
  // a middleware setting ctx.state.secret must not change the verification key anymore
  router.get('/secret', (ctx, next) => { ctx.state.secret = attacker.publicKey; return next(); }, jwt.middleware(), (ctx) => { ctx.body = 'ok'; });
  app.useRouter(router);
  const { port } = (await app.start(0, '127.0.0.1')).address();

  try {
    const status = async (method, path, claims, body) => (await req(port, method, path, { token: claims && token(claims), body })).status;

    assert.equal(await status('GET', '/api/users'), 401, 'no token -> 401 even in a public directory');
    assert.equal(await status('GET', '/api/open'), 200, 'route without _scopes stays public');

    assert.equal(await status('GET', '/api/users', { scope: 'users:read' }), 200, 'any: first scope');
    assert.equal(await status('GET', '/api/users', { scope: 'profile admin' }), 200, 'any: second scope in space separated claim');
    assert.equal(await status('GET', '/api/users', { scope: 'users:write' }), 403, 'any: none matches');
    assert.equal(await status('GET', '/api/users', { sub: '1' }), 403, 'missing scope claim -> 403');

    assert.equal(await status('GET', '/api/users/1', { scope: ['users:read'] }), 200, 'shorthand array, claim as array');
    assert.equal(await status('GET', '/api/users/1', { scope: 'admin' }), 403, 'shorthand means all');

    assert.equal(await status('DELETE', '/api/users/1', { scope: 'users:write owner' }), 200, 'all + any satisfied');
    assert.equal(await status('DELETE', '/api/users/1', { scope: 'users:write' }), 403, 'all without any');
    assert.equal(await status('DELETE', '/api/users/1', { scope: 'admin' }), 403, 'any without all');

    const denied = await req(port, 'POST', '/api/users', { token: token({ scope: 'users:read' }), body: {} });
    assert.equal(denied.status, 403, 'scopes are checked before validation');
    assert.equal(denied.body.code, 'INSUFFICIENT_SCOPE', 'error code');
    assert.equal(denied.headers['www-authenticate'], 'Bearer error="insufficient_scope", scope="users:write"', 'RFC 6750 challenge');
    assert.equal(await status('POST', '/api/users', { scope: 'users:write' }, {}), 400, 'validation after scopes');
    assert.equal(await status('POST', '/api/users', { scope: 'users:write' }, { name: 'a' }), 200, 'scope and body ok');

    const forged = jsonwebtoken.sign({ scope: 'admin users:write users:read' }, attacker.privateKey, { algorithm: 'RS256' });
    assert.equal((await req(port, 'GET', '/api/users', { token: forged })).status, 401, 'token signed with another key -> 401');
    assert.equal((await req(port, 'GET', '/secret', { token: forged })).status, 401, 'ctx.state.secret is ignored');

    assert.equal(await status('GET', '/manual', { scope: 'users:read' }), 401, 'requireScopes without jwt.middleware -> 401');

    const spec = (await req(port, 'GET', '/openapi.json')).body;
    assert.deepEqual(spec.paths['/api/users'].get.security, [{ bearerAuth: ['users:read'] }, { bearerAuth: ['admin'] }], 'any -> alternatives');
    assert.deepEqual(spec.paths['/api/users/{id}'].get.security, [{ bearerAuth: ['users:read'] }], 'all -> one requirement');
    assert.deepEqual(spec.paths['/api/users/{id}'].delete.security, [{ bearerAuth: ['users:write', 'admin'] }, { bearerAuth: ['users:write', 'owner'] }], 'all + any expanded');
    assert.ok(spec.paths['/api/users'].get.responses['403'], '403 documented');
    assert.equal(spec.paths['/api/open'].get.security, undefined, 'public route without security');
  } finally {
    await app.close();
  }

  // custom claim with dot path
  const custom = new KoaMicro();
  const cjwt = custom.jwt({ privateKey: join(dir, 'priv.pem'), publicKey: join(dir, 'pub.pem'), scopeClaim: 'auth.scp' });
  const crouter = new Router();
  crouter.get('/x', cjwt.middleware(), custom.requireScopes({ any: ['read'] }), (ctx) => { ctx.body = 'ok'; });
  custom.useRouter(crouter);
  const cport = (await custom.start(0, '127.0.0.1')).address().port;
  assert.equal((await req(cport, 'GET', '/x', { token: cjwt.sign({ auth: { scp: 'read' } }, 60) })).status, 200, 'custom claim path');
  assert.equal((await req(cport, 'GET', '/x', { token: cjwt.sign({ scope: 'read' }, 60) })).status, 403, 'default claim ignored with custom claim');
  await custom.close();

  // claim name that contains dots itself (namespaced claims)
  const named = new KoaMicro();
  const claim = 'https://example.com/roles';
  const njwt = named.jwt({ privateKey: join(dir, 'priv.pem'), publicKey: join(dir, 'pub.pem'), scopeClaim: claim });
  const nrouter = new Router();
  nrouter.get('/x', njwt.middleware(), named.requireScopes(['read']), (ctx) => { ctx.body = 'ok'; });
  named.useRouter(nrouter);
  const nport = (await named.start(0, '127.0.0.1')).address().port;
  assert.equal((await req(nport, 'GET', '/x', { token: njwt.sign({ [claim]: ['read'] }, 60) })).status, 200, 'namespaced claim');
  assert.equal((await req(nport, 'GET', '/x', { token: njwt.sign({ [claim]: ['write'] }, 60) })).status, 403, 'namespaced claim without the scope');
  await named.close();

  // registration errors
  const fails = async (scopes, pattern, msg) => {
    const d = routes('bad', `exports.post = async () => {}; exports._scopes = ${scopes};`);
    await assert.rejects(new KoaMicro().autoRoute(d, '/api'), pattern, msg);
  };
  await fails(`{ psot: ['a'] }`, /_scopes\.psot has no matching route export/, 'typo in key');
  await fails(`{ post: [] }`, /non-empty array/, 'empty shorthand');
  await fails(`{ post: { all: [] } }`, /non-empty array/, 'empty all');
  await fails(`{ post: {} }`, /need "all" and\/or "any"/, 'no condition');
  await fails(`{ post: { one: ['a'] } }`, /unknown key "one"/, 'unknown key');
  await fails(`{ post: ['users read'] }`, /invalid scope/, 'whitespace in scope');
  await fails(`{ post: ['a"b'] }`, /invalid scope/, 'quote in scope');
  await fails(`{ post: 'admin' }`, /must be an array or \{ all, any \}/, 'string instead of array');
  assert.throws(() => new KoaMicro().requireScopes({ any: [] }), /non-empty array/, 'requireScopes checks input');

  console.log('scopes: passed');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
