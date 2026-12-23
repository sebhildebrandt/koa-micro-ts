// catchErrors: 5xx details stay internal in production, 4xx and dev mode expose them.
import assert from 'node:assert/strict';
import { KoaMicro } from '../dist/index.js';

const serve = async (development) => {
  const app = new KoaMicro();
  app.errors = [];
  app.on('error', (err) => { app.errors.push(err); });
  app.development = development;
  app.catchErrors();
  app.use((ctx) => {
    if (ctx.path === '/bad') {
      ctx.throw(400, 'name missing', { headers: { 'Retry-After': '5' } });
    }
    throw new Error('db password wrong');
  });
  const { port } = (await app.start(0, '127.0.0.1')).address();
  return { app, base: `http://127.0.0.1:${port}` };
};

{
  const { app, base } = await serve(false);
  try {
    const res = await fetch(`${base}/boom`);
    assert.equal(res.status, 500, '500 status');
    const text = await res.text();
    assert.ok(!text.includes('db password'), '5xx message hidden in production');
    assert.equal(JSON.parse(text).message, 'Internal Server Error', 'generic 5xx message');

    const bad = await fetch(`${base}/bad`);
    assert.equal(bad.status, 400, '400 status');
    assert.equal(bad.headers.get('retry-after'), '5', 'headers of the error are kept');
    assert.match(bad.headers.get('content-type'), /application\/json/, 'still JSON');
    assert.equal((await bad.json()).message, 'name missing', '4xx message exposed');
    assert.deepEqual(app.errors.map((e) => e.message), ['db password wrong'], 'only the 5xx reaches the error event');
    assert.match(app.errors[0].stack, /catchErrors\.test\.mjs/, 'with stack trace');
  } finally {
    await app.close();
  }
}

{
  const { app, base } = await serve(true);
  try {
    const res = await fetch(`${base}/boom`);
    assert.equal((await res.json()).message, 'db password wrong', '5xx message exposed in development');
  } finally {
    await app.close();
  }
}

{
  // JSON parse errors quote the request body: it must not create extra log lines
  const app = new KoaMicro();
  const lines = [];
  app.log.error = (msg) => { lines.push(msg); };
  app.catchErrors();
  app.bodyParser({});
  const { port } = (await app.start(0, '127.0.0.1')).address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '[x\nfake \u001b[31m' });
    assert.equal(res.status, 400, 'invalid JSON is a 400');
    assert.equal(lines.length, 1, 'one log call');
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control chars are matched on purpose
    assert.ok(!/[\u0000-\u001f]/.test(lines[0]), 'no control characters in the log line');
  } finally {
    await app.close();
  }
}

{
  // rejections without a value still get the JSON error body
  const app = new KoaMicro();
  app.silent = true;
  app.catchErrors();
  app.use((ctx) => Promise.reject(ctx.path === '/null' ? null : undefined));
  const { port } = (await app.start(0, '127.0.0.1')).address();
  try {
    for (const path of ['/null', '/undefined']) {
      const res = await fetch(`http://127.0.0.1:${port}${path}`);
      assert.equal(res.status, 500, `${path}: status`);
      assert.equal((await res.json()).message, 'Internal Server Error', `${path}: JSON body`);
    }
  } finally {
    await app.close();
  }
}

console.log('catchErrors: passed');
