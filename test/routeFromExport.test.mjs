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
  ['/users/', 'star', { method: 'get', url: '/users/*' }],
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
