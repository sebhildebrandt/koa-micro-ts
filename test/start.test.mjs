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

console.log('start/close: passed');
