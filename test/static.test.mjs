// Basic checks for the static-serve wrapper gating (src/static.ts).
// Only the wrapper's own request gating is tested here; the actual file IO is
// koa-send (a tested dependency) and is exercised by the example app.
import assert from 'node:assert/strict';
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

console.log('static: passed');
