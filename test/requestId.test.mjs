// requestId(): generates or accepts a valid incoming id, exposes it in ctx.state, the response header and the log.
import assert from 'node:assert/strict';
import http from 'node:http';
import { KoaMicro, LogLevels } from '../dist/index.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const logs = [];

const serve = async (options) => {
  const app = new KoaMicro();
  app.requestId(options);
  app.logger({ level: LogLevels.http });
  app.log.http = (m) => logs.push(m);
  app.use((ctx) => { ctx.body = ctx.state.requestId; });
  const server = await app.start(0, '127.0.0.1');
  return { app, port: server.address().port };
};

const get = (port, headers = {}) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: '/', headers, agent: false }, (res) => {
    let body = '';
    res.on('data', (d) => { body += d; });
    res.on('end', () => resolve({ headers: res.headers, body }));
  }).on('error', reject);
});

const { app, port } = await serve();

const generated = await get(port);
assert.match(generated.body, UUID, 'generates a uuid without incoming header');
assert.equal(generated.headers['x-request-id'], generated.body, 'id is sent back in the response header');
assert.ok(logs.some((l) => l.includes(`[${generated.body}]`)), 'id appears in the request log');

const passed = await get(port, { 'X-Request-Id': 'abc-123.def:4_5' });
assert.equal(passed.body, 'abc-123.def:4_5', 'valid incoming id is kept');

const invalid = await get(port, { 'X-Request-Id': 'bad id <script>' });
assert.match(invalid.body, UUID, 'invalid incoming id is replaced');

const tooLong = await get(port, { 'X-Request-Id': 'a'.repeat(129) });
assert.match(tooLong.body, UUID, 'overlong incoming id is replaced');
await app.close();

const untrusted = await serve({ trustIncoming: false, header: 'X-Correlation-Id' });
const res = await get(untrusted.port, { 'X-Correlation-Id': 'abc' });
assert.match(res.body, UUID, 'incoming id ignored when not trusted');
assert.equal(res.headers['x-correlation-id'], res.body, 'custom header name is used');
await untrusted.app.close();

console.log('requestId: passed');
