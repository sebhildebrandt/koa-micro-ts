// catchErrors: 5xx details stay internal in production, 4xx and dev mode expose them.
import assert from 'node:assert/strict';
import { KoaMicro } from '../dist/index.js';

const serve = async (development) => {
  const app = new KoaMicro();
  app.development = development;
  app.catchErrors();
  app.use((ctx) => {
    if (ctx.path === '/bad') {
      ctx.throw(400, 'name missing');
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
    assert.equal((await bad.json()).message, 'name missing', '4xx message exposed');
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

console.log('catchErrors: passed');
