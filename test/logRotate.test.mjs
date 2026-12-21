// Log rotation with gzip: fast rotations must not lose lines or crash.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Logger, LogLevels } from '../dist/log.js';

const dir = mkdtempSync(join(tmpdir(), 'koa-micro-log-'));
try {
  const log = new Logger({ level: LogLevels.all, logTimestamp: false, logType: false, logFileName: 'app', logPath: dir, logFileMaxSize: 200, logFileMaxHistory: 1000, logFileZipHistory: true });
  const total = 500;
  for (let i = 0; i < total; i++) {
    log.info(`line-${i}`);
  }

  const files = readdirSync(dir);
  assert.ok(!files.includes('app.0.log'), 'rotated file compressed');

  let text = '';
  for (const f of files) {
    const buf = readFileSync(join(dir, f));
    text += f.endsWith('.gz') ? gunzipSync(buf).toString() : buf.toString();
  }
  const lines = new Set(text.split('\n').filter(Boolean));
  assert.equal(lines.size, total, 'no log line lost during rotation');
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log('log rotation: passed');
