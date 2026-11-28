// autoRoute registers literal paths before params and wildcards, independent of
// export order (module namespaces are alphabetical) and file order.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KoaMicro } from '../dist/index.js';
import { compareRouteSpecificity } from '../dist/autoRoute.js';

const sorted = ['/x{/*path}', '/x/:id/a', '/x', '/x/:id', '/x/get', '/x/:id/:id2', '/x/get/:id'].sort(compareRouteSpecificity);
assert.deepEqual(sorted, ['/x', '/x/get', '/x/get/:id', '/x/:id', '/x/:id/a', '/x/:id/:id2', '/x{/*path}'], 'specificity order');

const dir = mkdtempSync(join(tmpdir(), 'kmt-order-'));
try {
  const reply = (name) => `async (ctx) => { ctx.body = '${name}'; }`;
  mkdirSync(join(dir, 'users'));
  writeFileSync(join(dir, 'users/index.route.js'), `exports.detail = ${reply('detail')}; exports.get = ${reply('get')}; exports.list = ${reply('list')};`);
  writeFileSync(join(dir, 'users/me.route.js'), `exports.index = ${reply('me')};`);
  writeFileSync(join(dir, 'files.route.js'), `exports.star = ${reply('star')}; exports.get = ${reply('files-get')};`);
  writeFileSync(join(dir, 'index.route.js'), `exports.list = ${reply('root')};`);
  writeFileSync(join(dir, 'reindex.route.js'), `exports.list = ${reply('reindex')};`);

  const app = new KoaMicro();
  await app.autoRoute(dir, '/api');
  const { port } = (await app.start(0, '127.0.0.1')).address();
  const get = (path) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path, agent: false }, (res) => {
      let data = '';
      res.on('data', (d) => { data += d; });
      res.on('end', () => resolve(data));
    }).on('error', reject);
  });

  try {
    assert.equal(await get('/api/users/get'), 'get', '/users/get is not swallowed by /users/:id');
    assert.equal(await get('/api/users/me'), 'me', 'me.route wins over index detail');
    assert.equal(await get('/api/users/42'), 'detail', 'param route still works');
    assert.equal(await get('/api/users'), 'list', 'index.route base without trailing slash');
    assert.equal(await get('/api/users/'), 'list', 'index.route base with trailing slash');
    assert.equal(await get('/api'), 'root', 'root index.route at the mountpoint');
    assert.equal(await get('/api/'), 'root', 'root index.route with trailing slash');
    assert.equal(await get('/api/reindex'), 'reindex', 'only a whole index segment is stripped');
    assert.equal(await get('/api/files/get'), 'files-get', 'literal before wildcard');
    assert.equal(await get('/api/files/a/b'), 'star', 'wildcard for the rest');
  } finally {
    await app.close();
  }
  console.log('autoRoute order: passed');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
