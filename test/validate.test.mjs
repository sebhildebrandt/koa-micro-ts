// Schema validation: _schema in autoRoute files and app.validate() for manual routers.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { KoaMicro } from '../dist/index.js';

// minimal Standard Schema implementations, shared with the generated route files
const schemaLib = `
const schema = (check) => ({ '~standard': { version: 1, vendor: 'test', validate: check } });
const nameBody = schema((v) => typeof v?.name === 'string' && v.name.trim()
  ? { value: { name: v.name.trim().toUpperCase() } }
  : { issues: [{ message: 'name is required', path: [{ key: 'name' }] }] });
const numericId = schema(async (v) => /^\\d+$/.test(v?.id) ? { value: { id: Number(v.id) } } : { issues: [{ message: 'id must be numeric', path: ['id'] }] });
const limitQuery = schema((v) => v?.limit === undefined || /^\\d+$/.test(v.limit) ? { value: { limit: Number(v?.limit ?? 10) } } : { issues: [{ message: 'limit must be numeric', path: ['limit'] }] });
module.exports = { nameBody, numericId, limitQuery };
`;

const dir = mkdtempSync(join(tmpdir(), 'kmt-validate-'));
const schemasFile = join(dir, 'schemas.cjs');
writeFileSync(schemasFile, schemaLib);
const { nameBody } = createRequire(import.meta.url)(schemasFile);

const port = 4401;
const req = (method, path, body) => new Promise((resolve, reject) => {
  const r = http.request({ host: '127.0.0.1', port, path, method, agent: false, headers: { 'content-type': 'application/json' } }, (res) => {
    let data = '';
    res.on('data', (d) => { data += d; });
    res.on('end', () => resolve({ status: res.statusCode, body: res.headers['content-type']?.includes('json') ? JSON.parse(data) : data }));
  });
  r.on('error', reject);
  r.end(body === undefined ? undefined : JSON.stringify(body));
});

const routeFile = (path, src) => writeFileSync(path, `const { nameBody, numericId, limitQuery } = require(${JSON.stringify(schemasFile)});\n${src}\n`);

try {
  const pub = mkdtempSync(join(dir, 'pub-'));
  routeFile(join(pub, 'users.route.js'), `
exports.post = async (ctx) => { ctx.body = ctx.state.validated; };
exports.detail = async (ctx) => { ctx.body = ctx.state.validated; };
exports.list = async (ctx) => { ctx.body = { raw: ctx.params, validated: ctx.state.validated ?? null }; };
exports._schema = { post: { body: nameBody }, detail: { params: numericId, query: limitQuery } };
`);
  const priv = mkdtempSync(join(dir, 'priv-'));
  routeFile(join(priv, 'secret.route.js'), `
exports.post = async (ctx) => { ctx.body = 'ok'; };
exports._schema = { post: { body: nameBody } };
`);

  const app = new KoaMicro();
  app.bodyParser({});
  await app.autoRoute(pub, '/api');
  await app.autoRoute(priv, '/api', true);
  const { default: Router } = await import('@koa/router');
  const router = new Router();
  router.post('/manual', app.validate({ body: nameBody }), (ctx) => { ctx.body = ctx.state.validated; });
  app.useRouter(router);
  await app.start(port, '127.0.0.1');

  try {
    const ok = await req('POST', '/api/users', { name: '  ada ' });
    assert.equal(ok.status, 200, 'valid body passes');
    assert.deepEqual(ok.body, { body: { name: 'ADA' } }, 'transformed value in ctx.state.validated');

    const bad = await req('POST', '/api/users', { name: '' });
    assert.equal(bad.status, 400, 'invalid body is rejected');
    assert.equal(bad.body.code, 'VALIDATION_ERROR', 'error code');
    assert.deepEqual(bad.body.issues, [{ path: 'body.name', message: 'name is required' }], 'issue with path');

    const detail = await req('GET', '/api/users/42?limit=5');
    assert.deepEqual(detail.body, { params: { id: 42 }, query: { limit: 5 } }, 'params and query validated (async schema)');

    const badDetail = await req('GET', '/api/users/abc?limit=x');
    assert.equal(badDetail.status, 400, 'invalid params/query rejected');
    assert.deepEqual(badDetail.body.issues.map((i) => i.path).sort(), ['params.id', 'query.limit'], 'all failing parts reported');

    const noSchema = await req('GET', '/api/users');
    assert.equal(noSchema.body.validated, null, 'routes without schema are untouched');

    const unauth = await req('POST', '/api/secret', { name: '' });
    assert.equal(unauth.status, 401, 'auth runs before validation');

    const manual = await req('POST', '/manual', { name: 'x' });
    assert.deepEqual(manual.body, { body: { name: 'X' } }, 'app.validate works on manual routers');
    assert.equal((await req('POST', '/manual', {})).status, 400, 'app.validate rejects invalid input');
  } finally {
    await app.close();
  }

  // registration errors
  const fails = async (src, pattern, msg) => {
    const d = mkdtempSync(join(dir, 'bad-'));
    routeFile(join(d, 'x.route.js'), src);
    await assert.rejects(new KoaMicro().autoRoute(d, '/api'), pattern, msg);
  };
  await fails(`exports.post = async () => {}; exports._schema = { psot: { body: nameBody } };`, /_schema\.psot has no matching route export/, 'typo in schema key');
  await fails(`exports.post = async () => {}; exports._schema = { post: { body: { parse() {} } } };`, /"body" is not a Standard Schema/, 'non standard schema');
  await fails(`exports.post = async () => {}; exports._schema = { post: { headers: nameBody } };`, /unknown schema part "headers"/, 'unknown part');
  assert.throws(() => new KoaMicro().validate({ body: {} }), /not a Standard Schema/, 'app.validate checks schemas');

  console.log('validate: passed');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
