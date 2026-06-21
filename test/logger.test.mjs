// Basic checks for the Logger level gating (src/log.ts).
import assert from 'node:assert/strict';
import { Logger, LogLevels } from '../dist/log.js';

// default level is `all`
assert.equal(new Logger().logLevel(), LogLevels.all, 'default level all');

const logs = [];
const orig = console.log;
console.log = (m) => logs.push(m);
const opts = { logTimestamp: false, logType: false };

try {
  // level error: only error gets through, info is above the threshold
  const errLog = new Logger({ level: LogLevels.error, ...opts });
  assert.equal(errLog.logLevel(), LogLevels.error, 'logLevel reflects option');
  errLog.error('boom');
  errLog.info('quiet');
  errLog.warn('quiet');
  assert.equal(logs.length, 1, 'only error logged at error level');

  // level none: nothing logs
  logs.length = 0;
  const silent = new Logger({ level: LogLevels.none, ...opts });
  silent.error('x');
  silent.warn('x');
  assert.equal(logs.length, 0, 'none level silences everything');

  // level all: note/http/log all pass
  logs.length = 0;
  const all = new Logger({ level: LogLevels.all, ...opts });
  all.note('n');
  all.http('h');
  all.log('l');
  assert.equal(logs.length, 3, 'all level lets everything through');
} finally {
  console.log = orig;
}

console.log('logger: passed');
