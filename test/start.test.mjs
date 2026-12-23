// start() resolves with the listening server and rejects on listen errors; close() is awaitable.
import assert from 'node:assert/strict';
import { KoaMicro } from '../dist/index.js';

const a = new KoaMicro();
const server = await a.start(0, '127.0.0.1');
assert.equal(server.listening, true, 'start resolves once listening');
const { port } = server.address();
assert.ok(port > 0, 'port 0 picks a free port');

const b = new KoaMicro();
await assert.rejects(b.start(port, '127.0.0.1'), { code: 'EADDRINUSE' }, 'start rejects when the port is taken');
await b.close();

const c = new KoaMicro();
await assert.rejects(c.start(70000), { code: 'ERR_SOCKET_BAD_PORT' }, 'invalid port rejects instead of throwing');
await c.close();

await a.close();
assert.equal(server.listening, false, 'close resolves after the server stopped');
await new KoaMicro().close();

// restart after close(), closing twice is fine
const d = new KoaMicro();
d.health();
d.ready = true;
const handlers = process.listenerCount('SIGHUP');
d.gracefulShutdown({ signals: 'SIGHUP', forceExit: false });
await d.start(0, '127.0.0.1');
await d.close();
await d.close();
const restarted = await d.start(0, '127.0.0.1');
assert.equal((await fetch(`http://127.0.0.1:${restarted.address().port}/ready`)).status, 200, 'serves again after a restart');
assert.equal(process.listenerCount('SIGHUP') - handlers, 1, 'only the running server handles signals');
process.emit('SIGHUP', 'SIGHUP');
await new Promise((resolve) => { restarted.once('close', resolve); });
await d.start(0, '127.0.0.1');
d.ready = true;
assert.equal((await fetch(`http://127.0.0.1:${d.server.address().port}/ready`)).status, 200, 'ready again after shutdown and restart');
await d.close();

console.log('start/close: passed');
