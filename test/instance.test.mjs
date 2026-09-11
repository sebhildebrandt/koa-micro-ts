// Regression: feature methods must register on the instance (`this`), not on the
// exported module singleton. Before the fix, bodyParser/logger/apiHistoryFallback
// called `app.use(...)`, so they were no-ops on `new KoaMicro()`.
import assert from 'node:assert/strict';
import http from 'node:http';
import Router from '@koa/router';
import { KoaMicro, app as singleton } from '../dist/index.js';

const singletonBefore = singleton.middleware.length;
const port = 4400;
const app = new KoaMicro();

app.bodyParser({});
app.logger({ level: 4 });
app.static('./test');
app.apiHistoryFallback();

const router = new Router();
router.post('/echo', (ctx) => { ctx.body = { body: ctx.request.body }; });
app.useRouter(router);
app.start(port);

await new Promise((res) => {
  if (app.server.listening) { res(); } else { app.server.once('listening', res); }
});

try {
  const body = await new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port, path: '/echo', method: 'POST',
      headers: { 'content-type': 'application/json' }
    }, (res) => {
      let data = '';
      res.on('data', (d) => { data += d; });
      res.on('end', () => resolve(JSON.parse(data)));
    });
    req.on('error', reject);
    req.end(JSON.stringify({ a: 1 }));
  });

  assert.deepEqual(body.body, { a: 1 }, 'bodyParser parses JSON on an own instance');
  assert.equal(singleton.middleware.length, singletonBefore, 'instance methods do not touch the singleton');

  console.log('instance: passed');
} finally {
  app.close();
}
