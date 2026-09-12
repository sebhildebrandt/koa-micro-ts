// Runs all *.test.mjs checks. Each test file self-executes its asserts on import
// and throws on failure. Run after a build:  npm test
import './routeFromExport.test.mjs';
import './autoRouteShadow.test.mjs';
import './validators.test.mjs';
import './requestStats.test.mjs';
import './logger.test.mjs';
import './static.test.mjs';
import './integration.test.mjs';
import './instance.test.mjs';

console.log('\nall tests passed');
process.exit(0);
