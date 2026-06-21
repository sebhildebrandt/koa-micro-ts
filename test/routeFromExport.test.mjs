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
  // new: arbitrary depth (beyond the old 3-level / 5-id caps)
  ['/x/', 'detail_detail_detail_detail', { method: 'get', url: '/x/:id/:id2/:id3/:id4' }],
  // unknown export names are ignored
  ['/x/', 'bogus', null],
];

for (const [base, key, expected] of cases) {
  assert.deepEqual(routeFromExport(base, key), expected, `${base} + ${key}`);
}

console.log(`routeFromExport: ${cases.length} cases passed`);
