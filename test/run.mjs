// Runs all *.test.mjs checks. Each test file self-executes its asserts on import
// and throws on failure. Run after a build:  npm test
// Imported one after another: some tests use fixed ports or process signals.
const tests = [
  './routeFromExport.test.mjs',
  './autoRouteShadow.test.mjs',
  './autoRouteOrder.test.mjs',
  './autoRoutePath.test.mjs',
  './validators.test.mjs',
  './args.test.mjs',
  './requestStats.test.mjs',
  './logger.test.mjs',
  './logRotate.test.mjs',
  './static.test.mjs',
  './apiHistoryFallback.test.mjs',
  './cors.test.mjs',
  './catchErrors.test.mjs',
  './integration.test.mjs',
  './instance.test.mjs',
  './shutdown.test.mjs',
  './start.test.mjs',
  './shutdownEdge.test.mjs',
  './requestId.test.mjs',
  './validate.test.mjs',
  './apiDoc.test.mjs',
  './docsAndHealth.test.mjs',
  './openApi.test.mjs',
  './scopes.test.mjs',
  './swaggerUi.test.mjs',
  './jwtVerifyOnly.test.mjs',
  './jwtClaims.test.mjs',
  './jwtInstances.test.mjs',
  './changelog.test.mjs',
];

for (const test of tests) {
  await import(test);
}

console.log('\nall tests passed');
process.exit(0);
