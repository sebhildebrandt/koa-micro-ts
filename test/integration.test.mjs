// Basic integration checks against a running instance:
//   health (/live, /ready), stats (/stats) and the graceful-shutdown wiring.
import assert from 'node:assert/strict';
import http from 'node:http';
import { KoaMicro, app as singleton } from '../dist/index.js';

const port = 4399;
const app = new KoaMicro();
app.health({ name: 'test', version: '1.0.0' });
app.stats('/stats');
app.start(port);

await new Promise((res) => {
  if (app.server.listening) { res(); } else { app.server.once('listening', res); }
});

const get = (path) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path }, (res) => {
    let data = '';
    res.on('data', (d) => { data += d; });
    res.on('end', () => resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null }));
  }).on('error', reject);
});

try {
  // liveness
  const live = await get('/live');
  assert.equal(live.status, 200, 'live 200');
  assert.equal(live.body.check, 'liveness', 'live check');
  assert.equal(live.body.status, 'up', 'live status up');
  assert.equal(live.body.name, 'test', 'live name from option');
  assert.equal(live.body.version, '1.0.0', 'live version from option');

  // readiness toggles with app.ready
  const notReady = await get('/ready');
  assert.equal(notReady.status, 503, 'ready 503 before ready');
  assert.equal(notReady.body.status, 'not ready', 'ready status not ready');

  app.ready = true;
  const ready = await get('/ready');
  assert.equal(ready.status, 200, 'ready 200 once ready');
  assert.equal(ready.body.status, 'ready', 'ready status ready');

  // stats endpoint reflects the requests made so far
  const stats = await get('/stats');
  assert.equal(stats.status, 200, 'stats 200');
  assert.equal(stats.body.message, 'Request statistics', 'stats message');
  assert.equal(typeof stats.body.stats.totalRequests, 'number', 'stats totalRequests is number');
  assert.ok(stats.body.stats.totalRequests >= 1, 'stats counted requests');

  // graceful shutdown: smoke — the method wires http-graceful-shutdown without throwing.
  // (actual shutdown is signal-driven and would terminate this process, so it is not fired.)
  assert.equal(typeof singleton.gracefulShutdown, 'function', 'gracefulShutdown exists');
  assert.doesNotThrow(() => singleton.gracefulShutdown({ forceExit: false }), 'gracefulShutdown wires without throwing');

  console.log('integration: passed');
} finally {
  app.close();
}
