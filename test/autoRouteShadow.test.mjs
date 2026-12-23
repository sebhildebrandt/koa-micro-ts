// A wildcard route swallows everything below its base, including routes added by
// a later autoRoute() call — a public wildcard would silently disable the jwt
// auth of a private route. autoRoute must warn about that.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { autoRoute } from '../dist/autoRoute.js';
import { createJwt } from '../dist/jwt.js';

const root = mkdtempSync(join(tmpdir(), 'kmt-shadow-'));
mkdirSync(join(root, 'pub'));
mkdirSync(join(root, 'priv'));
writeFileSync(join(root, 'pub/index.route.js'), 'exports.star = async () => {};\n');
writeFileSync(join(root, 'priv/secret.route.js'), 'exports.index = async () => {};\n');

const warnings = [];
const app = { jwtInstance: createJwt(), use: () => app, log: { warn: (m) => warnings.push(m) } };

await autoRoute(app, join(root, 'pub'), '/api/v1');
assert.deepEqual(warnings, [], 'no warning for the wildcard itself');

await autoRoute(app, join(root, 'priv'), '/api/v1', true);
assert.equal(warnings.length, 1, 'shadowed auth route warns');
assert.match(warnings[0], /GET \/api\/v1\/secret is shadowed/, 'names the shadowed route');
assert.match(warnings[0], /jwt auth will never run/, 'flags the lost auth');

// A wildcard only shadows its own method: a POST wildcard leaves GET routes alone.
const root2 = mkdtempSync(join(tmpdir(), 'kmt-shadow2-'));
mkdirSync(join(root2, 'a'));
mkdirSync(join(root2, 'b'));
writeFileSync(join(root2, 'a/index.route.js'), 'exports.post_star = async () => {};\n');
writeFileSync(join(root2, 'b/thing.route.js'), 'exports.index = async () => {};\nexports.post = async () => {};\n');

const warnings2 = [];
const app2 = { jwtInstance: createJwt(), use: () => app2, log: { warn: (m) => warnings2.push(m) } };
await autoRoute(app2, join(root2, 'a'), '/api/v2');
await autoRoute(app2, join(root2, 'b'), '/api/v2');
assert.equal(warnings2.length, 1, 'only the POST route is reported as shadowed');
assert.match(warnings2[0], /POST \/api\/v2\/thing is shadowed/, 'names the shadowed POST route');

// Within one autoRoute() call routes are sorted by specificity, so a wildcard in
// the same file no longer shadows its literal or param siblings.
const root3 = mkdtempSync(join(tmpdir(), 'kmt-shadow3-'));
writeFileSync(join(root3, 'index.route.js'),
  'exports.post_star = async () => {};\nexports.post_users = async () => {};\nexports.post_detail = async () => {};\n');

const warnings3 = [];
let mounted3;
const app3 = { jwtInstance: createJwt(), use: (m) => { mounted3 ??= m; return app3; }, log: { warn: (m) => warnings3.push(m) } };
await autoRoute(app3, root3, '/api');
assert.deepEqual(warnings3, [], 'no shadowing within one call');
assert.deepEqual(mounted3.router.stack.map((l) => l.path), ['/api/users', '/api/:id', '/api{/*path}'], 'literal, param, wildcard');

// A non-terminal wildcard (`/api{/*path}/foo`) only matches paths ending in
// `/foo` and must not be reported as shadowing anything.
const root4 = mkdtempSync(join(tmpdir(), 'kmt-shadow4-'));
mkdirSync(join(root4, 'a'));
mkdirSync(join(root4, 'b'));
writeFileSync(join(root4, 'a/index.route.js'), 'exports.post_star_foo = async () => {};\n');
writeFileSync(join(root4, 'b/thing.route.js'), 'exports.post = async () => {};\n');

const warnings4 = [];
const app4 = { jwtInstance: createJwt(), use: () => app4, log: { warn: (m) => warnings4.push(m) } };
await autoRoute(app4, join(root4, 'a'), '/api');
await autoRoute(app4, join(root4, 'b'), '/api', true);
assert.deepEqual(warnings4, [], 'a non-terminal wildcard shadows nothing');

console.log('autoRoute shadowing: passed');
