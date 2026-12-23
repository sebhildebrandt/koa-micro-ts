import type { RouterMiddleware } from '@koa/router';
import type { ScopeRequirement } from './app.interface';

export interface NormalizedScopes {
  all: string[];
  any: string[];
}

// RFC 6749 scope-token: no whitespace, quotes or backslashes (also keeps the WWW-Authenticate header safe)
const SCOPE_TOKEN = /^[\x21\x23-\x5B\x5D-\x7E]+$/;

const scopeList = (value: unknown, label: string, key: string): string[] => {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${label}: "${key}" must be a non-empty array of scopes`);
  }
  for (const scope of value) {
    if (typeof scope !== 'string' || !SCOPE_TOKEN.test(scope)) {
      throw new Error(`${label}: invalid scope ${JSON.stringify(scope)}`);
    }
  }
  return value;
};

// fail at registration: a malformed requirement must never turn into "no requirement"
export const normalizeScopes = (requirement: unknown, label: string): NormalizedScopes => {
  if (Array.isArray(requirement)) {
    return { all: scopeList(requirement, label, 'scopes'), any: [] };
  }
  if (typeof requirement !== 'object' || requirement === null) {
    throw new Error(`${label}: scopes must be an array or { all, any }`);
  }
  for (const key of Object.keys(requirement)) {
    if (key !== 'all' && key !== 'any') {
      throw new Error(`${label}: unknown key "${key}" (allowed: all, any)`);
    }
  }
  const { all, any } = requirement as { all?: unknown; any?: unknown };
  const normalized = { all: scopeList(all, label, 'all'), any: scopeList(any, label, 'any') };
  if (!normalized.all.length && !normalized.any.length) {
    throw new Error(`${label}: scopes need "all" and/or "any"`);
  }
  return normalized;
};

const grantedScopes = (user: unknown, claim: string): Set<string> => {
  let value: unknown = user;
  // a claim name may contain dots itself, e.g. https://example.com/roles
  const path = typeof user === 'object' && user !== null && Object.hasOwn(user, claim) ? [claim] : claim.split('.');
  for (const part of path) {
    value = typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[part] : undefined;
  }
  if (typeof value === 'string') {
    return new Set(value.split(/\s+/).filter(Boolean));
  }
  if (Array.isArray(value)) {
    return new Set(value.filter((s): s is string => typeof s === 'string'));
  }
  return new Set();
};

export const scopesMiddleware = (required: NormalizedScopes, scopeClaim: () => string): RouterMiddleware => {
  const challenge = `Bearer error="insufficient_scope", scope="${[...required.all, ...required.any].join(' ')}"`;

  return async (ctx, next) => {
    const user: unknown = ctx.state.user;
    if (typeof user !== 'object' || user === null) {
      ctx.throw(401, 'Not authenticated');
    }
    const granted = grantedScopes(user, scopeClaim());
    const allowed = required.all.every((s) => granted.has(s)) && (!required.any.length || required.any.some((s) => granted.has(s)));
    if (!allowed) {
      ctx.set('WWW-Authenticate', challenge);
      ctx.status = 403;
      ctx.body = { status: 403, code: 'INSUFFICIENT_SCOPE', message: 'Forbidden', description: 'Missing required scope' };
      return;
    }
    await next();
  };
};

export const requireScopes = (requirement: ScopeRequirement, scopeClaim: () => string, label = 'requireScopes'): RouterMiddleware =>
  scopesMiddleware(normalizeScopes(requirement, label), scopeClaim);
