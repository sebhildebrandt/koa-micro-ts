import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/changelog.mjs', import.meta.url));
const cwd = mkdtempSync(join(tmpdir(), 'koa-micro-changelog-'));
const file = join(cwd, 'CHANGELOG.md');
const run = (command) =>
  spawnSync(process.execPath, [script, command], { cwd, encoding: 'utf8', env: { ...process.env, npm_new_version: '1.1.0' } });

try {
  writeFileSync(join(cwd, 'package.json'), '{"version":"1.1.0"}');
  writeFileSync(file, '# Changelog\n\n## [Unreleased]\n\n### Fixed\n\n- new\n\n## [1.0.0] - 2026-01-01\n\n- old\n');
  assert.notEqual(run('notes').status, 0);
  assert.equal(run('stamp').status, 0);
  assert.match(readFileSync(file, 'utf8'), /^## \[1\.1\.0\] - \d{4}-\d{2}-\d{2}$/m);
  assert.equal(run('notes').stdout, '### Fixed\n\n- new\n');
  assert.notEqual(run('stamp').status, 0);

  writeFileSync(file, '## [Unreleased]\n\n## [1.0.0]\n\n- old\n');
  assert.notEqual(run('check').status, 0);
} finally {
  rmSync(cwd, { recursive: true, force: true });
}

console.log('changelog: ok');
