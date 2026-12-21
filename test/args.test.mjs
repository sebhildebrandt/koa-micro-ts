// CLI argument parsing (src/args.ts).
import assert from 'node:assert/strict';
import argsNs from '../dist/args.js';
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

console.log('args: passed');
