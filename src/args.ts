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
        const value = val.substring(eq + 1);
        result[val.substring(2, Math.min(eq, 100))] = isNumeric(value) ? parseFloat(value) : value;
      } else if (val.startsWith('--') && val.length > 2) {
        const param = val.substring(2, 100);
        if (nextIsValue && next.trim() !== '=') {
          result[param] = isNumeric(args[index + 1]) ? parseFloat(args[index + 1]) : args[index + 1];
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
          result[part] = isNumeric(args[index + 1]) ? parseFloat(args[index + 1]) : args[index + 1];
          current++;
        }
      } else if (val.indexOf('=') >= 1) {
        const parts: string[] = val.split('=');
        if (alias[parts[0]]) {
          parts[0] = alias[parts[0]];
        }
        result[parts[0]] = isNumeric(parts[1]) ? parseFloat(parts[1]) : parts[1];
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
