import type { OpenApiInfo, RouteSchema, StandardSchemaV1 } from './app.interface';
import type { NormalizedScopes } from './scopes';

type JsonSchema = Record<string, unknown>;

const typeMap: Record<string, JsonSchema> = {
  string: { type: 'string' },
  number: { type: 'number' },
  integer: { type: 'integer' },
  int: { type: 'integer' },
  boolean: { type: 'boolean' },
  bool: { type: 'boolean' },
  object: { type: 'object' },
  date: { type: 'string', format: 'date-time' },
};

const apiDocType = (type = ''): JsonSchema => {
  const t = type.trim().toLowerCase();
  if (t.endsWith('[]')) {
    return { type: 'array', items: apiDocType(t.slice(0, -2)) };
  }
  return typeMap[t] ?? { type: 'string' };
};

const typedDefault = (schema: JsonSchema, value: string): unknown => {
  if ((schema.type === 'number' || schema.type === 'integer') && Number.isFinite(Number(value))) {
    return Number(value);
  }
  if (schema.type === 'boolean' && (value === 'true' || value === 'false')) {
    return value === 'true';
  }
  return value;
};

// shortcut: only libraries implementing Standard JSON Schema contribute schemas, others fall back to the apidoc tags
const toJsonSchema = (schema?: StandardSchemaV1): JsonSchema | undefined => {
  const converter = schema?.['~standard'].jsonSchema;
  if (!converter) {
    return undefined;
  }
  try {
    const { $schema, ...rest } = converter.input({ target: 'draft-2020-12' });
    return rest;
  } catch {
    return undefined;
  }
};

// koa/path-to-regexp syntax -> OpenAPI path template
const toOpenApiPath = (path: string): { path: string; pathParams: string[] } => {
  let p = (path.split('?')[0] ?? '').replace(/:(\w+)/g, '{$1}');
  if (p.length > 1) {
    p = p.replace(/\/+$/, '');
  }
  const pathParams = [...p.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string);
  return { path: p || '/', pathParams };
};

const parseExample = (text: unknown): { status?: string; example?: unknown } => {
  if (typeof text !== 'string' || !text) {
    return {};
  }
  const status = /HTTP\/[\d.]+\s+(\d{3})/.exec(text)?.[1];
  const start = text.search(/[{[]/);
  if (start === -1) {
    return { status };
  }
  try {
    return { status, example: JSON.parse(text.slice(start)) };
  } catch {
    return { status };
  }
};

const firstLine = (text: unknown): string => (typeof text === 'string' ? text.split('\n')[0]?.trim() ?? '' : '');

const validationErrorSchema: JsonSchema = {
  type: 'object',
  properties: {
    status: { type: 'integer', example: 400 },
    code: { type: 'string', example: 'VALIDATION_ERROR' },
    message: { type: 'string' },
    description: { type: 'string' },
    issues: {
      type: 'array',
      items: { type: 'object', properties: { path: { type: 'string' }, message: { type: 'string' } }, required: ['path', 'message'] },
    },
  },
  required: ['status', 'code', 'message', 'issues'],
};

const operation = (entry: any, group: string, pathParams: string[]) => {
  const schema: RouteSchema = entry.schema ?? {};
  const method = String(entry.method).toLowerCase();
  const parameters: JsonSchema[] = [];
  const seen = new Set<string>();
  const addParam = (param: JsonSchema & { name: string; in: string }) => {
    const key = `${param.in}:${param.name}`;
    if (!seen.has(key)) {
      seen.add(key);
      parameters.push(param);
    }
  };

  for (const [part, location] of [['params', 'path'], ['query', 'query']] as const) {
    const json = toJsonSchema(schema[part]);
    const props = (json?.properties ?? {}) as Record<string, JsonSchema>;
    const required = (json?.required ?? []) as string[];
    for (const [name, propSchema] of Object.entries(props)) {
      const { description, ...rest } = propSchema;
      addParam({ name, in: location, required: location === 'path' || required.includes(name), schema: rest, ...(description ? { description } : {}) });
    }
  }
  for (const param of entry.params ?? []) {
    if (!param?.name) {
      continue;
    }
    const location = pathParams.includes(param.name) ? 'path' : 'query';
    const type = apiDocType(param.type);
    addParam({
      name: param.name,
      in: location,
      required: location === 'path' || !!param.mandatory,
      schema: param.default ? { ...type, default: typedDefault(type, param.default) } : type,
      ...(param.description ? { description: param.description } : {}),
    });
  }
  for (const name of pathParams) {
    addParam({ name, in: 'path', required: true, schema: { type: 'string' } });
  }

  const op: Record<string, unknown> = { tags: [group] };
  const summary = firstLine(entry.description) || firstLine(entry.name);
  if (summary) {
    op.summary = summary;
  }
  if (typeof entry.description === 'string' && entry.description.includes('\n')) {
    op.description = entry.description;
  }
  if (parameters.length) {
    op.parameters = parameters;
  }

  let bodySchema = toJsonSchema(schema.body);
  if (!bodySchema && entry.bodyParams?.length) {
    const properties: Record<string, JsonSchema> = {};
    const required: string[] = [];
    for (const param of entry.bodyParams) {
      if (!param?.name) {
        continue;
      }
      properties[param.name] = { ...apiDocType(param.type), ...(param.description ? { description: param.description } : {}) };
      if (param.mandatory) {
        required.push(param.name);
      }
    }
    bodySchema = { type: 'object', properties, ...(required.length ? { required } : {}) };
  }
  if (bodySchema) {
    const { example } = parseExample(entry.paramsExample);
    op.requestBody = {
      required: true,
      content: { 'application/json': { schema: bodySchema, ...(example !== undefined ? { example } : {}) } },
    };
  }

  const success = parseExample(entry.successExample);
  const responses: Record<string, unknown> = {
    [success.status ?? (method === 'post' ? '201' : '200')]: {
      description: 'Success',
      ...(success.example !== undefined ? { content: { 'application/json': { example: success.example } } } : {}),
    },
  };
  if (schema.body || schema.query || schema.params) {
    responses['400'] = {
      description: 'Validation failed',
      content: { 'application/json': { schema: { $ref: '#/components/schemas/ValidationError' } } },
    };
  }
  if (entry.secure) {
    responses['401'] = { description: 'Not authorized' };
    // alternatives in the security array are OR-ed: one requirement per "any" scope, each with all "all" scopes
    const scopes: NormalizedScopes | undefined = entry.scopes;
    if (!scopes) {
      op.security = [{ bearerAuth: [] }];
    } else if (scopes.any.length) {
      op.security = scopes.any.map((scope) => ({ bearerAuth: [...scopes.all, scope] }));
    } else {
      op.security = [{ bearerAuth: scopes.all }];
    }
    if (scopes) {
      responses['403'] = { description: 'Missing required scope' };
    }
  }
  if (entry.error) {
    const error = parseExample(entry.errorExample);
    const status = error.status ?? 'default';
    if (!(status in responses)) {
      responses[status] = {
        description: firstLine(entry.error) || 'Error',
        ...(error.example !== undefined ? { content: { 'application/json': { example: error.example } } } : {}),
      };
    }
  }
  op.responses = responses;
  return op;
};

export const createOpenApi = (apiDocObj: Record<string, any[]>, info: OpenApiInfo = {}) => {
  const paths: Record<string, Record<string, unknown>> = {};
  // OpenAPI treats /a/{id} and /a/{key} as the same path, so only the first template per shape is kept
  const shapes = new Map<string, string>();
  let secure = false;
  let validated = false;

  for (const [group, entries] of Object.entries(apiDocObj)) {
    for (const entry of entries ?? []) {
      // wildcards match several segments, which OpenAPI path parameters cannot express
      if (!entry?.method || !entry.path || /\{\/\*\w+\}/.test(entry.path)) {
        continue;
      }
      const { path, pathParams } = toOpenApiPath(String(entry.path));
      const shape = path.replace(/\{\w+\}/g, '{}');
      if ((shapes.get(shape) ?? path) !== path) {
        continue;
      }
      shapes.set(shape, path);
      const method = String(entry.method).toLowerCase();
      paths[path] = paths[path] ?? {};
      if (paths[path][method]) {
        continue;
      }
      paths[path][method] = operation(entry, group, pathParams);
      secure ||= !!entry.secure;
      validated ||= !!(entry.schema?.body || entry.schema?.query || entry.schema?.params);
    }
  }

  const components: Record<string, unknown> = {};
  if (secure) {
    components.securitySchemes = { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } };
  }
  if (validated) {
    components.schemas = { ValidationError: validationErrorSchema };
  }

  return {
    openapi: '3.1.0',
    info: {
      title: info.title ?? process.env.APP_NAME ?? 'API',
      version: info.version ?? process.env.APP_VERSION ?? '1.0.0',
      ...(info.description ? { description: info.description } : {}),
    },
    paths,
    ...(Object.keys(components).length ? { components } : {}),
  };
};
