// Request gating and file delivery of the static-serve wrapper (src/static.ts).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KoaMicro } from '../dist/index.js';
import { serve } from '../dist/static.js';

// non-GET/HEAD requests are passed straight through
{
  const mw = serve('./');
  let nextCalled = false;
  await mw({ method: 'POST', path: '/anything' }, async () => { nextCalled = true; });
  assert.ok(nextCalled, 'POST falls through to next');
}

// requests outside the configured mountPoint are passed through (no send)
{
  const mw = serve('./', { mountPoint: '/assets' });
  let nextCalled = false;
  await mw({ method: 'GET', path: '/other/app.js' }, async () => { nextCalled = true; });
  assert.ok(nextCalled, 'path outside mountPoint falls through to next');
}

// real files; the same options object can be reused for several directories
{
  const dir = mkdtempSync(join(tmpdir(), 'kmt-static-'));
  const app = new KoaMicro();
  try {
    for (const name of ['a', 'b']) {
      mkdirSync(join(dir, name));
      writeFileSync(join(dir, name, 'file.txt'), name);
    }
    writeFileSync(join(dir, 'b', 'only-b.txt'), 'only b');
    writeFileSync(join(dir, 'a', '.hidden'), 'secret');
    const options = { maxAge: 1000 };
    app.static(join(dir, 'a'), options);
    app.static(join(dir, 'b'), options);
    app.static(join(dir, 'b'), { mountPoint: '/assets' });
    assert.deepEqual(options, { maxAge: 1000 }, 'options are not modified');

    const { port } = (await app.start(0, '127.0.0.1')).address();
    const get = async (path) => {
      const res = await fetch(`http://127.0.0.1:${port}${path}`);
      return res.status === 200 ? res.text() : res.status;
    };
    assert.equal(await get('/file.txt'), 'a', 'first directory wins');
    assert.equal(await get('/only-b.txt'), 'only b', 'second directory is the fallback');
    assert.equal(await get('/assets/file.txt'), 'b', 'mountPoint is stripped');
    assert.equal(await get('/.hidden'), 404, 'hidden files are not served');
    assert.equal(await get('/missing.txt'), 404, 'missing file');
    assert.equal(await get('/..%2fa%2ffile.txt'), 403, 'no path traversal');
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log('static: passed');
