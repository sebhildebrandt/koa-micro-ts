import type { RouterMiddleware } from '@koa/router';
import type { RouteSchema, StandardSchemaIssue, StandardSchemaV1, ValidationIssue } from './app.interface';

const PARTS = ['body', 'query', 'params'] as const;

const isStandardSchema = (value: unknown): value is StandardSchemaV1 =>
  typeof value === 'object' && value !== null && typeof (value as StandardSchemaV1)['~standard']?.validate === 'function';

// fail at registration: a typo would otherwise silently disable validation
export const assertRouteSchema = (schema: unknown, label: string): RouteSchema => {
  if (typeof schema !== 'object' || schema === null) {
    throw new Error(`${label}: schema must be an object with body, query and/or params`);
  }
  for (const [part, value] of Object.entries(schema)) {
    if (!(PARTS as readonly string[]).includes(part)) {
      throw new Error(`${label}: unknown schema part "${part}" (allowed: ${PARTS.join(', ')})`);
    }
    if (!isStandardSchema(value)) {
      throw new Error(`${label}: "${part}" is not a Standard Schema (zod >= 3.24, valibot, arktype, ...)`);
    }
  }
  return schema as RouteSchema;
};

const issuePath = (part: string, path: StandardSchemaIssue['path'] = []) =>
  [part, ...path.map((seg) => (typeof seg === 'object' ? seg.key : seg))].map(String).join('.');

export const validate = (schema: RouteSchema, label = 'validate'): RouterMiddleware => {
  assertRouteSchema(schema, label);
  return async (ctx, next) => {
    const input = { body: (ctx.request as { body?: unknown }).body, query: ctx.query, params: ctx.params };
    const validated: Record<string, unknown> = {};
    const issues: ValidationIssue[] = [];

    for (const part of PARTS) {
      const partSchema = schema[part];
      if (!partSchema) { continue; }
      const result = await partSchema['~standard'].validate(input[part]);
      if (result.issues) {
        for (const issue of result.issues) {
          issues.push({ path: issuePath(part, issue.path), message: issue.message });
        }
      } else {
        validated[part] = result.value;
      }
    }

    if (issues.length) {
      ctx.status = 400;
      ctx.body = { status: 400, code: 'VALIDATION_ERROR', message: 'Validation failed', description: '', issues };
      return;
    }
    ctx.state.validated = validated;
    await next();
  };
};
