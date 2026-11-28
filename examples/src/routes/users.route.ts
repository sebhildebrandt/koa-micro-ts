import { z } from 'zod';
import type { ApiDocsMeta, RouteSchemas } from '../../../dist/index';

const users = [
  { id: 1, name: 'Ada', email: 'ada@example.com', age: 36 },
  { id: 2, name: 'Linus', email: 'linus@example.com', age: 28 },
];

export const _schema: RouteSchemas = {
  list: {
    query: z.object({ limit: z.coerce.number().int().min(1).max(100).default(10) }),
  },
  detail: {
    params: z.object({ id: z.coerce.number().int().positive() }),
  },
  post: {
    body: z.object({
      name: z.string().trim().min(1),
      email: z.email(),
      age: z.number().int().min(0).optional(),
    }),
  },
};

export const _docs: ApiDocsMeta = {
  list: 'List users (query: limit 1-100, default 10)',
  detail: 'Get a user by numeric id',
  post: {
    description: 'Create a user (body: name, email, optional age)',
    paramsExample: '{ "name": "Grace", "email": "grace@example.com", "age": 45 }',
  },
};

export const list = async (ctx: any) => {
  const { limit } = ctx.state.validated.query;
  ctx.body = users.slice(0, limit);
};

export const detail = async (ctx: any) => {
  const { id } = ctx.state.validated.params;
  const user = users.find((u) => u.id === id);
  if (!user) {
    ctx.throw(404, 'User not found');
  }
  ctx.body = user;
};

export const post = async (ctx: any) => {
  const user = { id: users.length + 1, ...ctx.state.validated.body };
  users.push(user);
  ctx.status = 201;
  ctx.body = user;
};
