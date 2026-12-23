

// ==================================================================================
// jwt.ts
// ----------------------------------------------------------------------------------
// Description:   jsonwebtoken wrapper (for koa)
//                for Node.js
// Copyright:     (c) 2025
// Author:        Sebastian Hildebrandt
// ----------------------------------------------------------------------------------
// Contributors:  -
// ----------------------------------------------------------------------------------
// Usage:
//
// - handles keys as provides in config
// - config default values
// - config: any = {
//     algorithm: 'RS256',
//     expires: 43200, // in seconds. Default: 12h
//     privateKey: 'rs256.priv',
//     publicKey: 'rs256.pub'
//   };
// ----------------------------------------------------------------------------------
// License:       MIT
// ==================================================================================

import { readFileSync } from 'node:fs';
import _jwt from 'jsonwebtoken';
import type { JwtOptions } from './app.interface';

const verifyAsync = (token: any, secret: any, opts: any): Promise<any> =>
  new Promise((resolve, reject) => {
    _jwt.verify(token, secret, opts, (error: any, decoded: any) => {
      error ? reject(error) : resolve(decoded);
    });
  });

const bearerToken = (ctx: any): string | undefined => {
  const parts = ctx.header.authorization?.split(' ');
  return parts?.length === 2 && /^Bearer$/i.test(parts[0]) ? parts[1] : undefined;
};

const verify = _jwt.verify;
const decode = _jwt.decode;

const catchErrors = (message?: any) => {

  return async (ctx: any, next: any) => {
    try {
      await next(); // Attempt to go through the JWT Validator
    } catch (e: any) {
      if (e.status === 401) {
        // Prepare response to user.
        let errorMmessage = '401 Forbidden - Not authorized';
        if (e.message && e.name) {
          errorMmessage = e.message.replace(/(\r\n|\n|\r)/gm, '');
        }
        ctx.status = e.status;
        const forbidden = message || errorMmessage;

        ctx.body = typeof forbidden === 'function' ? forbidden.call(ctx, ctx) : forbidden;
        // throw e;
      } else {
        throw e; // Pass the error to the next handler since it wasn't a JWT error.
      }
    }
  };
};

// keys and options live per app instance: a second app must never replace the keys of the first
export const createJwt = () => {
  let publicKey: any;
  let privateKey: any;

  const config: any = {
    algorithm: 'RS256',
    expires: 43200, // in seconds. Default: 12h
    privateKey: 'rs256.priv',
    publicKey: 'rs256.pub',
    scopeClaim: 'scope',
    issuer: undefined as string | undefined,
    audience: undefined as string | string[] | undefined
  };

  const init = (options: JwtOptions = {}) => {
    config.algorithm = options.algorithm || config.algorithm;
    config.expires = options.expires || config.expires;
    config.privateKey = options.privateKey || config.privateKey;
    config.publicKey = options.publicKey || config.publicKey;
    config.scopeClaim = options.scopeClaim || config.scopeClaim;
    config.issuer = options.issuer || config.issuer;
    config.audience = options.audience || config.audience;

    // always (re)load keys so a second init() with new paths is not silently ignored
    publicKey = readFileSync(config.publicKey);
    try {
      privateKey = readFileSync(config.privateKey);
    } catch (err) {
      // verify-only services have no private key; an explicitly configured one must exist
      if (options.privateKey) {
        throw err;
      }
      privateKey = undefined;
    }
  };

  // read per request, so init() order relative to middleware() does not matter
  const claimChecks = () => ({
    ...(config.issuer ? { issuer: config.issuer } : {}),
    ...(config.audience ? { audience: config.audience } : {})
  });

  const middleware = () => {
    return async (ctx: any, next: any) => {
      if (!ctx.header.authorization) {
        ctx.throw(401, 'No Authorization header found\n');
      }
      if (ctx.header.authorization.split(' ').length !== 2) {
        ctx.throw(401, 'Bad Authorization header format. Format is "Authorization: Bearer <token>"\n');
      }
      if (!publicKey) {
        ctx.throw(401, 'Invalid secret\n');
      }
      let user: any;
      try {
        user = await verifyAsync(bearerToken(ctx), publicKey, { algorithms: [config.algorithm], ...claimChecks() });
      } catch {
        user = undefined;
      }
      if (!user) {
        ctx.throw(401, 'Invalid token\n');
      }
      // only expose the verified payload — never unverified decode() results
      ctx.jwt = user;
      ctx.state = ctx.state || {};
      ctx.state.user = user;
      await next();
    };
  };

  const sign = (claims: any, expiresIn?: any) => {
    if (!privateKey) {
      throw new Error('jwt.sign: no privateKey configured');
    }
    expiresIn = expiresIn || config.expires || 3600;
    // jsonwebtoken rejects issuer/audience options when the payload already has iss/aud
    const isObject = typeof claims === 'object' && claims !== null;
    return _jwt.sign(claims, privateKey, {
      algorithm: config.algorithm,
      expiresIn,
      ...(config.issuer && isObject && !('iss' in claims) ? { issuer: config.issuer } : {}),
      ...(config.audience && isObject && !('aud' in claims) ? { audience: config.audience } : {})
    });
  };

  const check = async (ctx: any) => {
    const token = bearerToken(ctx);
    if (publicKey && token) {
      try {
        const user = await verifyAsync(token, publicKey, { algorithms: [config.algorithm], ...claimChecks() });
        ctx.jwt = _jwt.decode(token);
        ctx.jwt.user = user;
      } catch {
        ctx.jwt = {};
      }
    }
    return ctx.jwt;
  };

  const scopeClaim = (): string => config.scopeClaim;

  return {
    middleware,
    init,
    sign,
    check,
    scopeClaim,
    verify,
    decode,
    catchErrors
  };
};
