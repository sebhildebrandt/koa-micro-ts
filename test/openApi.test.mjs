// OpenAPI 3.1 export: conversion of the collected doc entries and the served document.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KoaMicro } from '../dist/index.js';
import { createOpenApi } from '../dist/openApi.js';

const withJson = (json) => ({ '~standard': { version: 1, vendor: 'test', validate: (v) => ({ value: v }), jsonSchema: { input: () => ({ $schema: 'x', ...json }) } } });
const plain = { '~standard': { version: 1, vendor: 'test', validate: (v) => ({ value: v }) } };

const spec = createOpenApi({
  Users: [
    {
      method: 'get', path: '/api/users/?query', description: 'List users\nwith paging', secure: false,
      params: [{ name: 'limit', type: 'Number', mandatory: false, default: '10', description: 'page size' }, { name: 'tags', type: 'String[]', mandatory: true }],
      bodyParams: [], successExample: 'HTTP/1.1 200 OK\n  [{ "id": 1 }]',
    },
    {
      method: 'post', path: '/api/users', description: 'Create user', secure: true,
      params: [], bodyParams: [{ name: 'name', type: 'String', mandatory: true }, { name: 'age', type: 'Number', mandatory: false }],
      paramsExample: '{ "name": "Ada" }', successExample: '', error: 'Conflict', errorExample: 'HTTP/1.1 409 Conflict\n {"message":"exists"}',
    },
    {
      method: 'put', path: '/api/users/:id', description: 'Update', secure: false, params: [], bodyParams: [],
      schema: { params: withJson({ type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] }), body: withJson({ type: 'object', properties: { name: { type: 'string' } } }) },
    },
    { method: 'delete', path: '/api/users/:userId', description: 'Conflicting shape', params: [], bodyParams: [] },
    { method: 'get', path: '/api/files{/*path}', description: 'Wildcard', params: [], bodyParams: [] },
    { method: 'patch', path: '/api/plain/:id', description: 'No JSON schema', params: [], bodyParams: [], schema: { body: plain } },
  ],
}, { title: 'Test API', version: '2.0.0' });

assert.equal(spec.openapi, '3.1.0', 'openapi version');
assert.deepEqual(spec.info, { title: 'Test API', version: '2.0.0' }, 'info from options');
assert.deepEqual(Object.keys(spec.paths).sort(), ['/api/plain/{id}', '/api/users', '/api/users/{id}'], 'query suffix stripped, wildcard and shape conflict skipped');

const list = spec.paths['/api/users'].get;
assert.equal(list.summary, 'List users', 'summary from first line');
assert.equal(list.description, 'List users\nwith paging', 'multi-line description kept');
assert.deepEqual(list.parameters, [
  { name: 'limit', in: 'query', required: false, schema: { type: 'number', default: 10 }, description: 'page size' },
  { name: 'tags', in: 'query', required: true, schema: { type: 'array', items: { type: 'string' } } },
], 'apidoc params mapped to query parameters');
assert.deepEqual(list.responses['200'].content['application/json'].example, [{ id: 1 }], 'success example parsed');

const create = spec.paths['/api/users'].post;
assert.deepEqual(create.requestBody.content['application/json'].schema, { type: 'object', properties: { name: { type: 'string' }, age: { type: 'number' } }, required: ['name'] }, 'body from apidoc tags');
assert.deepEqual(create.requestBody.content['application/json'].example, { name: 'Ada' }, 'params example');
assert.deepEqual(create.security, [{ bearerAuth: [] }], 'secure route requires bearer auth');
assert.ok(create.responses['201'] && create.responses['401'], 'post defaults to 201, secure adds 401');
assert.deepEqual(create.responses['409'], { description: 'Conflict', content: { 'application/json': { example: { message: 'exists' } } } }, 'error response');

const update = spec.paths['/api/users/{id}'].put;
assert.deepEqual(update.parameters, [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], 'path param from JSON schema');
assert.deepEqual(update.requestBody.content['application/json'].schema, { type: 'object', properties: { name: { type: 'string' } } }, 'body from JSON schema, $schema removed');
assert.equal(update.responses['400'].content['application/json'].schema.$ref, '#/components/schemas/ValidationError', 'validated route documents 400');

const patch = spec.paths['/api/plain/{id}'].patch;
assert.deepEqual(patch.parameters, [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], 'path param fallback without JSON schema');
assert.equal(patch.requestBody, undefined, 'no body schema without JSON schema support');
assert.ok(patch.responses['400'], 'still documents 400');

assert.ok(spec.components.securitySchemes.bearerAuth, 'bearer scheme');
assert.ok(spec.components.schemas.ValidationError, 'validation error schema');

// served document, built from autoRoute and protected by apiDocAuth
const dir = mkdtempSync(join(tmpdir(), 'kmt-openapi-'));
try {
  writeFileSync(join(dir, 'items.route.js'), `
const s = (json) => ({ '~standard': { version: 1, vendor: 't', validate: (v) => ({ value: v }), jsonSchema: { input: () => json } } });
exports.detail = async (ctx) => { ctx.body = {}; };
exports._schema = { detail: { params: s({ type: 'object', properties: { id: { type: 'integer' } } }) } };
exports._docs = { detail: 'Get item' };
`);
  const get = (port, path) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path, agent: false }, (res) => {
      let data = '';
      res.on('data', (d) => { data += d; });
      res.on('end', () => resolve({ status: res.statusCode, data }));
    }).on('error', reject);
  });

  const app = new KoaMicro();
  app.openApi = '/openapi.json';
  app.health();
  await app.autoRoute(dir, '/api');
  const { port } = (await app.start(0, '127.0.0.1')).address();
  const res = await get(port, '/openapi.json');
  await app.close();
  const served = JSON.parse(res.data);
  assert.equal(res.status, 200, 'spec served');
  assert.deepEqual(served.paths['/api/items/{id}'].get.parameters[0].schema, { type: 'integer' }, 'route schema in served spec');
  assert.equal(served.paths['/api/items/{id}'].get.summary, 'Get item', '_docs description used');
  assert.ok(served.paths['/live'] && served.paths['/ready'], 'health endpoints included');

  const htmlApp = new KoaMicro();
  htmlApp.apiDoc = '/docs';
  await htmlApp.autoRoute(dir, '/api');
  const hport = (await htmlApp.start(0, '127.0.0.1')).address().port;
  const first = await get(hport, '/docs');
  const second = await get(hport, '/docs');
  await htmlApp.close();
  assert.equal(first.status, 200, 'apiDoc html served');
  assert.ok(first.data.includes('/api/items/:id'), 'apiDoc html lists route');
  assert.equal(first.data, second.data, 'apiDoc html stable across requests');

  const secured = new KoaMicro();
  secured.openApi = '/openapi.json';
  secured.apiDocAuth = true;
  const sport = (await secured.start(0, '127.0.0.1')).address().port;
  assert.equal((await get(sport, '/openapi.json')).status, 401, 'apiDocAuth protects the spec');
  await secured.close();

  console.log('openApi: passed');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
