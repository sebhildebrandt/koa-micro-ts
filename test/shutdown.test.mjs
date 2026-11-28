// Graceful shutdown must be wired to the http.Server: in-flight requests finish,
// /ready reports 503 while draining and the shutdown completes without waiting for the timeout.
import assert from 'node:assert/strict';
import http from 'node:http';
import { KoaMicro } from '../dist/index.js';

const port = 4398;
const app = new KoaMicro();
app.health();
app.ready = true;
app.use(async (ctx, next) => {
  if (ctx.path !== '/slow') { return next(); }
  await new Promise((r) => setTimeout(r, 300));
  ctx.body = 'done';
});

const get = (path) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path, agent: false }, (res) => {
    let data = '';
    res.on('data', (d) => { data += d; });
    res.on('end', () => resolve({ status: res.statusCode, body: data }));
  }).on('error', reject);
});

let readyDuringShutdown;
let finished;
const done = new Promise((r) => { finished = r; });
app.gracefulShutdown({
  signals: 'SIGUSR2',
  forceExit: false,
  timeout: 10000,
  preShutdown: async () => { readyDuringShutdown = await get('/ready'); },
  finally: () => finished(),
});
app.start(port);
await new Promise((r) => { if (app.server.listening) { r(); } else { app.server.once('listening', r); } });

const slow = get('/slow');
await new Promise((r) => setTimeout(r, 50));
const t0 = Date.now();
process.emit('SIGUSR2', 'SIGUSR2');

const res = await slow;
assert.equal(res.status, 200, 'in-flight request completes');
assert.equal(res.body, 'done', 'in-flight request body');
assert.equal(readyDuringShutdown.status, 503, '/ready is 503 while shutting down');
assert.equal(app.ready, false, 'app.ready reset on shutdown');

await Promise.race([done, new Promise((_, rej) => setTimeout(() => rej(new Error('shutdown hung')), 3000))]);
assert.ok(Date.now() - t0 < 3000, 'shutdown does not wait for the timeout');
assert.equal(app.server.listening, false, 'server closed');

console.log('graceful shutdown: passed');
