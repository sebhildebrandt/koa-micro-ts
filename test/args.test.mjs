// CLI argument parsing (src/args.ts).
import assert from 'node:assert/strict';
import argsNs from '../dist/args.js';
import { KoaMicro } from '../dist/index.js';
const parseArgs = argsNs.default ?? argsNs;

const parse = (argv, alias) => {
  const orig = process.argv;
  process.argv = ['node', 'script', ...argv];
  try {
    return parseArgs(alias);
  } finally {
    process.argv = orig;
  }
};

assert.deepEqual(parse(['--port=3000', '--name=a=b']), { port: 3000, name: 'a=b' }, '--key=value');
assert.deepEqual(parse(['--port', '3000', '--name', 'abc']), { port: 3000, name: 'abc' }, '--key value');
assert.deepEqual(parse(['--offset', '-1', '--dev']), { offset: -1, dev: true }, 'negative number value');
assert.deepEqual(parse(['-v', '--verbose']), { v: true, verbose: true }, 'flags');
assert.deepEqual(parse(['-p', '8080'], { p: 'port' }), { port: 8080 }, 'alias with value');
assert.deepEqual(parse(['-p', '-1'], { p: 'port' }), { port: -1 }, 'alias with negative value');
assert.deepEqual(parse(['key=val']), { key: 'val' }, 'bare key=value');
assert.deepEqual(parse(['url=http://x?a=1&b=2']), { url: 'http://x?a=1&b=2' }, 'bare key=value splits at the first =');
assert.deepEqual(parse(['p=80'], { p: 'port' }), { port: 80 }, 'bare key=value with alias');
for (const text of ['0x10', '01234', '1.10', '1e3', '12345678901234567890', 'Infinity', 'NaN', '']) {
  assert.deepEqual(parse([`--v=${text}`]), { v: text }, `stays text: ${text}`);
}
for (const num of [0, -1, 1.5, 3000]) {
  assert.deepEqual(parse([`--v=${num}`]), { v: num }, `number: ${num}`);
}

// development mode exposes error details, so switching it off must work
const development = (argv, env) => {
  const origArgv = process.argv;
  const origEnv = process.env.DEVELOPMENT;
  process.argv = ['node', 'script', ...argv];
  if (env === undefined) { delete process.env.DEVELOPMENT; } else { process.env.DEVELOPMENT = env; }
  try {
    const app = new KoaMicro();
    app.parseArgs();
    return app.development;
  } finally {
    process.argv = origArgv;
    if (origEnv === undefined) { delete process.env.DEVELOPMENT; } else { process.env.DEVELOPMENT = origEnv; }
  }
};
for (const argv of [['--dev'], ['--development'], ['--dev=true'], ['--development', '1']]) {
  assert.equal(development(argv), true, `on: ${argv}`);
}
for (const argv of [[], ['--development=false'], ['--dev', 'false'], ['--dev=0'], ['--dev=FALSE']]) {
  assert.equal(development(argv), false, `off: ${argv}`);
}
assert.equal(development([], '1'), true, 'on by environment');
for (const env of ['false', '0', '']) {
  assert.equal(development([], env), false, `off by environment: ${env}`);
}
assert.equal(development(['--dev=false'], 'true'), false, 'argument wins over environment');

console.log('args: passed');
