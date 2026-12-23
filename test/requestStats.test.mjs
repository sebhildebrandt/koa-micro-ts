// Basic checks for the request-stats middleware (src/requestStats.ts).
import assert from 'node:assert/strict';
import { createRequestStats } from '../dist/requestStats.js';

const { requestStats, requestStatsMiddleware } = createRequestStats();

const run = (status, path) => requestStatsMiddleware({ status, path }, async () => {});

const before = requestStats.totalRequests;
await run(200, '/foo');
assert.equal(requestStats.totalRequests, before + 1, 'totalRequests increments');
assert.ok(requestStats.statusCounts['2xx'] >= 1, '2xx bucket');
assert.ok(requestStats.pathCounts['/foo'] >= 1, 'path counted');
assert.equal(typeof requestStats.lastRequestTime, 'string', 'lastRequestTime set');
assert.equal(typeof requestStats.avgResponseTime, 'number', 'avgResponseTime is number');

// status buckets
await run(404, '/missing');
await run(500, '/boom');
assert.ok(requestStats.statusCounts['4xx'] >= 1, '4xx bucket');
assert.ok(requestStats.statusCounts['5xx'] >= 1, '5xx bucket');

// responseTimes is capped at 100
for (let i = 0; i < 105; i++) {
  await run(200, '/x' + (i % 3));
}
assert.equal(requestStats.responseTimes.length, 100, 'responseTimes capped at 100');

// thrown errors are counted and passed on
{
  const { requestStats: stats, requestStatsMiddleware: mw } = createRequestStats();
  const fail = (err) => mw({ status: 404, path: '/fail' }, async () => { throw err; });
  await assert.rejects(fail(Object.assign(new Error('no'), { status: 401 })), /no/, 'error is rethrown');
  await assert.rejects(fail(new Error('boom')), /boom/);
  assert.deepEqual(stats.statusCounts, { '4xx': 1, '5xx': 1 }, 'thrown errors counted by status');
  assert.equal(stats.pathCounts['/fail'], 2, 'path of failed requests counted');
}

// each factory call keeps its own counters (one store per app instance)
const other = createRequestStats();
assert.equal(other.requestStats.totalRequests, 0, 'separate stores do not share counters');

console.log('requestStats: passed');
