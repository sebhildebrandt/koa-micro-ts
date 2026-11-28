import { randomUUID } from 'node:crypto';
import type { Middleware } from 'koa';
import type { RequestIdOptions } from './app.interface';

// incoming ids end up in logs and response headers, so only short, plain tokens are accepted
const VALID_ID = /^[\w.:-]{1,128}$/;

export const requestId = (options: RequestIdOptions = {}): Middleware => {
  const header = options.header ?? 'X-Request-Id';
  const trustIncoming = options.trustIncoming ?? true;

  return async (ctx, next) => {
    const incoming = ctx.get(header);
    const id = trustIncoming && VALID_ID.test(incoming) ? incoming : randomUUID();
    ctx.state.requestId = id;
    ctx.set(header, id);
    await next();
  };
};
