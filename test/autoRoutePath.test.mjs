// autoRoute must accept a path relative to the cwd (dynamic import() alone would
// resolve it relative to dist/autoRoute.js).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { autoRoute } from '../dist/autoRoute.js';

const dir = mkdtempSync(join(tmpdir(), 'kmt-relpath-'));
try {
  writeFileSync(`${dir}/hello.route.js`, 'exports.index = async (ctx) => { ctx.body = "hi"; };\n');
  let mounted;
  const app = { use: (m) => { mounted ??= m; return app; } };
  await autoRoute(app, relative(process.cwd(), dir), '/api');
  assert.ok(mounted, 'routes mounted from a relative path');
  assert.ok(mounted.router.stack.some((l) => l.path === '/api/hello'), 'route /api/hello registered');
  await assert.rejects(autoRoute(app, join(dir, 'missing'), '/api'), /ENOENT/, 'missing route directory throws');
  symlinkSync(join(dir, 'nowhere'), join(dir, 'broken'));
  await assert.rejects(autoRoute(app, dir, '/api'), /ENOENT/, 'unreadable entry below the route directory throws');
  console.log('autoRoute relative path: passed');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
