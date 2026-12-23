// ==================================================================================
// args.ts
// ----------------------------------------------------------------------------------
// Description:   tiny CLI args parser
//                for Node.js
// Copyright:     (c) 2025
// Author:        Sebastian Hildebrandt
// ----------------------------------------------------------------------------------
// Contributors:  -
// ----------------------------------------------------------------------------------
// Usage:
//
// import Args from './args';
// const args = parseArgs({
//   v: 'verbose'       // alternative arg
// });
// returns an object with all CLI Arguments parsed
// ----------------------------------------------------------------------------------
// License:       MIT
// ==================================================================================

import type { Args } from './app.interface';

export default (alias?: Record<string, string>): Args => {
  alias = alias || {};
  function isNumeric(n: any) {
    return !isNaN(parseFloat(n)) && isFinite(n);
  }

  // convert only if nothing gets lost: 01234, 0x10, 1.10 or long ids stay text
  function toValue(value: string) {
    const num = Number(value);
    return Number.isFinite(num) && String(num) === value ? num : value;
  }

  const args = process.argv.slice(2);

  const result: Args = {};
  let current = 0;
  args.forEach((val, index) => {
    if (index === current) {
      current = index + 1;
      const next = args[index + 1];
      const nextIsValue = !!next && (!next.startsWith('-') || isNumeric(next));
      if (val.startsWith('--') && val.length > 2 && val.indexOf('=') > 2) {
        const eq = val.indexOf('=');
        result[val.substring(2, Math.min(eq, 100))] = toValue(val.substring(eq + 1));
      } else if (val.startsWith('--') && val.length > 2) {
        const param = val.substring(2, 100);
        if (nextIsValue && next.trim() !== '=') {
          result[param] = toValue(next);
          current++;
        } else {
          result[param] = true;
        }
      } else if (val.startsWith('-') && val.length > 1) {
        let part = '';
        for (let i = 1; i < val.length; i++) {
          part = val.substring(i, i + 1);
          if (alias?.[part]) {
            part = alias[part];
          }
          result[part] = true;
        }
        if (nextIsValue && next.indexOf('=') === -1) {
          if (alias[part]) {
            part = alias[part];
          }
          result[part] = toValue(next);
          current++;
        }
      } else if (val.indexOf('=') >= 1) {
        const eq = val.indexOf('=');
        const key = val.substring(0, eq);
        result[alias[key] || key] = toValue(val.substring(eq + 1));
      } else {
        if (alias[val]) {
          val = alias[val];
        }
        result[val] = true;
      }
    }
  });
  return result;
};
