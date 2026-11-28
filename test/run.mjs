// Runs all *.test.mjs checks. Each test file self-executes its asserts on import
// and throws on failure. Run after a build:  npm test
import './routeFromExport.test.mjs';
import './autoRouteShadow.test.mjs';
import './autoRouteOrder.test.mjs';
import './autoRoutePath.test.mjs';
import './validators.test.mjs';
import './requestStats.test.mjs';
import './logger.test.mjs';
import './static.test.mjs';
import './integration.test.mjs';
import './instance.test.mjs';
import './shutdown.test.mjs';
import './start.test.mjs';
import './shutdownEdge.test.mjs';
import './requestId.test.mjs';
import './validate.test.mjs';
import './openApi.test.mjs';
import './scopes.test.mjs';

console.log('\nall tests passed');
process.exit(0);
