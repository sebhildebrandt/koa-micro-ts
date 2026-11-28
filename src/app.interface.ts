import type {
  ParameterizedContext,
} from "koa";

import type {
  Stats,
} from "node:fs";
import type GracefulShutdown from 'http-graceful-shutdown';
import type { Algorithm } from 'jsonwebtoken';

export interface KoaErrors {
  message: string;
  code?: string;
  description?: string;
}

export interface BodyParserOptions {
  patchNode?: boolean;
  patchKoa?: boolean;
  jsonLimit?: string | number;
  formLimit?: string | number;
  textLimit?: string | number;
  encoding?: string;
  multipart?: boolean;
  urlencoded?: boolean;
  text?: boolean;
  json?: boolean;
  jsonStrict?: boolean;
  includeUnparsed?: boolean;
  formidable?: any;
}

export type ApiDocMetaValue = string | {
  description?: string;
  paramsExample?: string;
  successExample?: string;
  error?: string;
  errorExample?: string;
};

export interface ApiDocsMeta {
  group?: string;
  [exportName: string]: ApiDocMetaValue | undefined;
}

export interface FallbackOptions {
  index?: string;
  ignore?: string | string[];
}

type SetHeaders = (res: ParameterizedContext["res"], path: string, stats: Stats) => any;
export interface StaticServeOptions {
  maxAge?: number | undefined;
  immutable?: boolean | undefined;
  hidden?: boolean | undefined;
  root?: string | undefined;
  mountPoint?: string | undefined;
  index?: string | false | undefined;
  gzip?: boolean | undefined;
  brotli?: boolean | undefined;
  format?: boolean | undefined;
  setHeaders?: SetHeaders | undefined;
  extensions?: string[] | false | undefined;
}

export interface HealthOptions {
  livePath?: string;
  readyPath?: string;
  isReady?: () => boolean | Promise<boolean>;
  name?: string;
  version?: string;
}

export interface CorsOptions {
  origin?: string | string[] | ((ctx: ParameterizedContext) => string | undefined);
  allowMethods?: string[];
  allowHeaders?: string[];
  exposeHeaders?: string[];
  credentials?: boolean;
  maxAge?: string | number;
}

export interface JwtOptions {
  algorithm?: Algorithm;
  expires?: number;
  privateKey?: string;
  publicKey?: string;
  // token claim holding the granted scopes (space separated string or array), dot paths allowed
  scopeClaim?: string;
  // required `iss` claim; also set by jwt.sign()
  issuer?: string;
  // required `aud` claim (token must contain one of them); also set by jwt.sign()
  audience?: string | string[];
}

export type ShutdownOptions = GracefulShutdown.Options;

export type Args = Record<string, string | number | boolean>;

export interface RequestIdOptions {
  header?: string;
  trustIncoming?: boolean;
}

// Standard Schema v1 (https://standardschema.dev), implemented by zod >= 3.24, valibot, arktype, ...
export interface StandardSchemaIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }>;
}

export type StandardSchemaResult =
  | { readonly value: unknown; readonly issues?: undefined }
  | { readonly issues: ReadonlyArray<StandardSchemaIssue> };

export interface StandardSchemaV1 {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => StandardSchemaResult | Promise<StandardSchemaResult>;
    // Standard JSON Schema (optional, e.g. zod >= 4.2): used for the OpenAPI export
    readonly jsonSchema?: {
      readonly input: (options: { readonly target: string }) => Record<string, unknown>;
    };
  };
}

export interface RouteSchema {
  body?: StandardSchemaV1;
  query?: StandardSchemaV1;
  params?: StandardSchemaV1;
}

export interface RouteSchemas {
  [exportName: string]: RouteSchema | undefined;
}

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface OpenApiInfo {
  title?: string;
  version?: string;
  description?: string;
}

// string[] is short for { all: [...] }; with both keys, both conditions must hold
export type ScopeRequirement = string[] | { all?: string[]; any?: string[] };

export interface RouteScopes {
  [exportName: string]: ScopeRequirement | undefined;
}
