import type { ApiDocsMeta } from '../../../../dist/index';

// auto-generated API doc metadata (no full @api block needed)
export const _docs: ApiDocsMeta = {
  index_detail_address_detail: {
    description: 'Display interleaved id and address params',
    successExample: 'HTTP/1.1 200 OK\n    {\n      "id": "1",\n      "id2": "2"\n    }',
  },
};

/**
 * @api {get} /api/v1/resource/?query Display all query params
 * @apiName Get with Query
 * @apiGroup Example API
 *
 * @apiParam {string} firstname Firstname as query parameter (example)
 * @apiParam {string} lastname Lastname as query parameter (example)
 *
 * @apiSuccessExample Success-Response:
 *     HTTP/1.1 200 OK
 *     {
 *       "firstname": "John",
 *       "lastname": "Doe"
 *     }
 */

exports.index = async (ctx: any, next: any) => {
  ctx.body = ctx.query;
};

/**
 * @api {get} /api/v1/resource/:id Display ID params
 * @apiName Get with id params
 * @apiGroup Example API
 *
 * @apiParam {string} id ID as query parameter (example)
 *
 * @apiSuccessExample Success-Response:
 *     HTTP/1.1 200 OK
 *     {
 *       "id": "ID",
 *     }
 */

exports.detail = async (ctx: any, next: any) => {
  ctx.body = ctx.params; // changed in v6
};

// interleaved literal + param segments → GET /api/v1/resource/:id/address/:id2
exports.index_detail_address_detail = async (ctx: any, next: any) => {
  ctx.body = ctx.params; // changed in v6
};

// wildcards work for every method → /api/v1/resource{/*path}
// ctx.params.path is undefined at the base itself
exports.star = async (ctx: any, next: any) => {
  ctx.body = { method: 'GET', path: ctx.params.path ?? '' };
};

exports.post_star = async (ctx: any, next: any) => {
  ctx.body = { method: 'POST', path: ctx.params.path ?? '' };
};

exports.put_star = async (ctx: any, next: any) => {
  ctx.body = { method: 'PUT', path: ctx.params.path ?? '' };
};

exports.delete_star = async (ctx: any, next: any) => {
  ctx.body = { method: 'DELETE', path: ctx.params.path ?? '' };
};
