// Minimal assert check for routeFromExport (no test framework).
// Run after a build:  node test/routeFromExport.test.mjs
import assert from 'node:assert/strict';
import { routeFromExport } from '../dist/autoRoute.js';

const cases = [
  // backwards compatibility
  ['/users/', 'index', { method: 'get', url: '/users/' }],
  ['/users/', 'list', { method: 'get', url: '/users/' }],
  ['/users/', 'get', { method: 'get', url: '/users/get' }],
  ['/users/', 'set', { method: 'get', url: '/users/set' }],
  ['/users/', 'star', { method: 'get', url: '/users{/*path}' }],
  // wildcards work for every method and combine with params
  ['/users/', 'post_star', { method: 'post', url: '/users{/*path}' }],
  ['/users/', 'put_star', { method: 'put', url: '/users{/*path}' }],
  ['/users/', 'delete_star', { method: 'delete', url: '/users{/*path}' }],
  ['/users/', 'put_detail_star', { method: 'put', url: '/users/:id{/*path}' }],
  ['/users/', 'delete_detail_address_star', { method: 'delete', url: '/users/:id/address{/*path}' }],
  ['/users/', 'post_star_foo', { method: 'post', url: '/users{/*path}/foo' }],
  // a second wildcard gets its own name so registration stays valid
  ['/users/', 'star_star', { method: 'get', url: '/users{/*path}{/*path2}' }],
  // segment-exact: a literal `stars` is NOT turned into a wildcard
  ['/users/stars/', 'index', { method: 'get', url: '/users/stars/' }],
  // a `star` DIRECTORY stays literal — only export-name tokens become wildcards
  ['/files/star/', 'index', { method: 'get', url: '/files/star/' }],
  ['/files/star/', 'detail', { method: 'get', url: '/files/star/:id' }],
  ['/files/star/', 'post_star', { method: 'post', url: '/files/star{/*path}' }],
  ['/users/', 'detail', { method: 'get', url: '/users/:id' }],
  ['/users/', 'post', { method: 'post', url: '/users/' }],
  ['/users/', 'put_detail', { method: 'put', url: '/users/:id' }],
  ['/users/', 'delete_detail_detail', { method: 'delete', url: '/users/:id/:id2' }],
  // new: interleaved literal + param segments
  ['/customer/', 'delete_detail_address_detail', { method: 'delete', url: '/customer/:id/address/:id2' }],
  ['/customer/', 'post_detail_orders', { method: 'post', url: '/customer/:id/orders' }],
  ['/customer/', 'index_detail_address_detail', { method: 'get', url: '/customer/:id/address/:id2' }],
  // every HTTP method as base
  ['/x/', 'put', { method: 'put', url: '/x/' }],
  ['/x/', 'delete_detail', { method: 'delete', url: '/x/:id' }],
  ['/x/', 'post_detail', { method: 'post', url: '/x/:id' }],
  // `get` head keeps its literal /get segment, then params follow
  ['/x/', 'get_detail', { method: 'get', url: '/x/get/:id' }],
  ['/x/', 'set_detail', { method: 'get', url: '/x/set/:id' }],
  // arbitrary depth (beyond the old 3-level / 5-id caps)
  ['/x/', 'detail_detail_detail_detail', { method: 'get', url: '/x/:id/:id2/:id3/:id4' }],
  ['/x/', 'detail_detail_detail_detail_detail_detail', { method: 'get', url: '/x/:id/:id2/:id3/:id4/:id5/:id6' }],
  // params from `detail` directories in the base path combine with export params
  ['/customers/detail/address/', 'detail', { method: 'get', url: '/customers/:id/address/:id2' }],
  // multiple literals interleaved with params
  ['/x/', 'post_detail_orders_detail', { method: 'post', url: '/x/:id/orders/:id2' }],
  // segment-exact substitution: a literal `details` is NOT turned into a param
  ['/order/details/', 'index', { method: 'get', url: '/order/details/' }],
  ['/order/details/', 'detail', { method: 'get', url: '/order/details/:id' }],
  // unknown export names are ignored
  ['/x/', 'bogus', null],
  ['/x/', '', null],
];

for (const [base, key, expected] of cases) {
  assert.deepEqual(routeFromExport(base, key), expected, `${base} + ${key}`);
}

console.log(`routeFromExport: ${cases.length} cases passed`);

// Every generated URL must be registrable on the real router (path-to-regexp 8
// rejects a bare `*`), and `star` must still match the base and any subpath.
const { default: Router } = await import('@koa/router');
for (const [base, key, expected] of cases) {
  if (!expected) { continue; }
  const router = new Router();
  router[expected.method](expected.url, () => {});
}
// star must match the base (with and without trailing slash) and any subpath,
// and hand the remainder to the handler as `ctx.params.path`.
const { default: Koa } = await import('koa');
const starUrl = routeFromExport('/users/', 'star').url;
const starApp = new Koa();
const starRouter = new Router();
starRouter.get(starUrl, (ctx) => { ctx.body = { path: ctx.params.path ?? '' }; });
starRouter.post(routeFromExport('/users/', 'post_star').url, (ctx) => { ctx.body = { post: ctx.params.path ?? '' }; });
starRouter.put(routeFromExport('/users/', 'put_detail_star').url, (ctx) => { ctx.body = { id: ctx.params.id, path: ctx.params.path ?? '' }; });
starApp.use(starRouter.routes());
const server = starApp.listen(0);
try {
  const base = `http://localhost:${server.address().port}`;
  for (const [url, expectedPath] of [['/users', ''], ['/users/', ''], ['/users/a/b', 'a/b']]) {
    const res = await fetch(base + url);
    assert.equal(res.status, 200, `star matches ${url}`);
    assert.deepEqual(await res.json(), { path: expectedPath }, `star params for ${url}`);
  }
  // wildcards on writing methods carry the remainder the same way
  const post = await fetch(`${base}/users/a/b`, { method: 'POST' });
  assert.deepEqual(await post.json(), { post: 'a/b' }, 'post_star params');
  const put = await fetch(`${base}/users/42/x/y`, { method: 'PUT' });
  assert.deepEqual(await put.json(), { id: '42', path: 'x/y' }, 'put_detail_star params');
} finally {
  server.close();
}

console.log('routeFromExport: star wildcard passed');
