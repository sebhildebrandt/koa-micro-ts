// gracefulShutdown is wired only once per server, and a failing preShutdown leaves the app ready again.
import assert from 'node:assert/strict';
import { KoaMicro } from '../dist/index.js';

const app = new KoaMicro();
app.ready = true;
const before = process.listenerCount('SIGHUP');
app.gracefulShutdown({
  signals: 'SIGHUP',
  forceExit: false,
  preShutdown: () => { throw new Error('deregister failed'); },
});
await app.start(0, '127.0.0.1');
app.gracefulShutdown({ signals: 'SIGHUP', forceExit: false });
await assert.rejects(app.start(0, '127.0.0.1'), /already running/, 'second start rejects');
assert.equal(process.listenerCount('SIGHUP') - before, 1, 'shutdown handler wired once');

process.emit('SIGHUP', 'SIGHUP');
await new Promise((r) => setTimeout(r, 50));
assert.equal(app.ready, true, 'ready restored after failed preShutdown');
assert.equal(app.server.listening, true, 'server keeps running');
process.exitCode = undefined;

await app.close();
console.log('graceful shutdown edge cases: passed');
