// A wildcard route swallows everything below its base, including routes added by
// a later autoRoute() call — a public wildcard would silently disable the jwt
// auth of a private route. autoRoute must warn about that.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { autoRoute } from '../dist/autoRoute.js';

const root = mkdtempSync(join(tmpdir(), 'kmt-shadow-'));
mkdirSync(join(root, 'pub'));
mkdirSync(join(root, 'priv'));
writeFileSync(join(root, 'pub/index.route.js'), 'exports.star = async () => {};\n');
writeFileSync(join(root, 'priv/secret.route.js'), 'exports.index = async () => {};\n');

const warnings = [];
const app = { use: () => app, log: { warn: (m) => warnings.push(m) } };

await autoRoute(app, join(root, 'pub'), '/api/v1');
assert.deepEqual(warnings, [], 'no warning for the wildcard itself');

await autoRoute(app, join(root, 'priv'), '/api/v1', true);
assert.equal(warnings.length, 1, 'shadowed auth route warns');
assert.match(warnings[0], /GET \/api\/v1\/secret is shadowed/, 'names the shadowed route');
assert.match(warnings[0], /jwt auth will never run/, 'flags the lost auth');

console.log('autoRoute shadowing: passed');
