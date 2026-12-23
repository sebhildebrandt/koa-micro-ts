// Log rotation with gzip: fast rotations must not lose lines or crash.
import assert from 'node:assert/strict';
import { closeSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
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

  // size counts bytes: 'äää\n' is 7 bytes, so two lines reach a 13 byte limit
  const bytes = new Logger({ level: LogLevels.all, logTimestamp: false, logType: false, logFileName: 'bytes', logPath: dir, logFileMaxSize: 13 });
  bytes.info('äää');
  bytes.info('äää');
  assert.equal(readFileSync(join(dir, 'bytes.1.log'), 'utf8'), 'äää\näää\n', 'rotates by byte size');

  // external rotation (logrotate "create" mode): the logger must reopen the moved file
  const ext = new Logger({ level: LogLevels.all, logTimestamp: false, logType: false, logFileName: 'ext', logPath: dir });
  ext.info('before');
  renameSync(join(dir, 'ext.log'), join(dir, 'ext.log.1'));
  ext.logFdChecked = 0; // skip the once-per-second check interval
  ext.info('after');
  assert.equal(readFileSync(join(dir, 'ext.log'), 'utf8'), 'after\n', 'new file after external move');
  assert.equal(readFileSync(join(dir, 'ext.log.1'), 'utf8'), 'before\n', 'moved file keeps old lines');

  // size suffixes are case-insensitive, unknown formats fail at startup
  for (const [value, expected] of [['10M', 10485760], ['10m', 10485760], ['1.5k', 1536], ['2 MB', 2097152], ['1g', 1073741824], ['500', 500], [42, 42]]) {
    assert.equal(new Logger({ logFileMaxSize: value }).logFileMaxSize, expected, `size ${value}`);
  }
  assert.throws(() => new Logger({ logFileMaxSize: '10x' }), /invalid logFileMaxSize/, 'unknown size suffix throws');

  const { error } = console;
  const errors = [];
  console.error = (msg) => { errors.push(msg); };
  try {
    // failing rotation: a directory blocks the history file, logging continues in the current file
    mkdirSync(join(dir, 'blocked.1.log', 'x'), { recursive: true });
    const blocked = new Logger({ level: LogLevels.all, logTimestamp: false, logType: false, logFileName: 'blocked', logPath: dir, logFileMaxSize: 10, logFileMaxHistory: 1 });
    for (let i = 0; i < 5; i++) { blocked.info(`line-${i}-long`); }
    assert.equal(readFileSync(join(dir, 'blocked.log'), 'utf8').split('\n').length - 1, 5, 'no line lost when rotation fails');
    assert.match(errors[0], /log rotation failed/, 'failed rotation is reported');

    // log directory removed: no throw, no write into a reused file descriptor, recovery once it is back
    const gone = join(dir, 'gone');
    const lost = new Logger({ level: LogLevels.all, logTimestamp: false, logType: false, logFileName: 'lost', logPath: gone });
    rmSync(gone, { recursive: true });
    lost.logFdChecked = 0;
    lost.info('one');
    const fd = openSync(join(dir, 'victim.txt'), 'w');
    lost.info('two');
    closeSync(fd);
    assert.equal(readFileSync(join(dir, 'victim.txt'), 'utf8'), '', 'closed fd is never written to');
    assert.match(errors.at(-1), /not writable.*two/, 'line goes to stderr instead');
    mkdirSync(gone);
    lost.info('three');
    assert.equal(readFileSync(join(gone, 'lost.log'), 'utf8'), 'three\n', 'logging recovers');
  } finally {
    console.error = error;
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log('log rotation: passed');
