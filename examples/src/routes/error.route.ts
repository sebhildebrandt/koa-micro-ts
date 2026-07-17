

import type { KoaErrors } from '../../../dist/index';

/** Throws a forced error to demonstrate error handling */
exports.index = async (ctx: any, next: any) => {
  const err: KoaErrors = new Error('FORCED ERROR');
  err.code = 'CODE_0001';
  err.description = 'Error Description';

  throw err;
};
