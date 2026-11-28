import * as path from "node:path";
import { app, type Application, LogLevels } from "../../dist/index.js";

// setting variables only for demo purposes.
// You can set this as environment variables
process.env.APP_NAME = "example-service";
process.env.VERSION = "1.0.0";

// request id per request (before logger, so log lines carry it)
app.requestId();

// initialize logger
app.logger({
	level: LogLevels.all, // highest level, log all
	// logFileName: 'server',
	// logPath: './examples/dist/',
	// logFileMaxSize: 2000,
	// logFileMaxHistory: 5,
	// logFileZipHistory: true,
});

// always set limits — unbounded bodies/uploads are a DoS vector
app.bodyParser({
	multipart: true,
	jsonLimit: "1mb",
	formLimit: "56kb",
	formidable: { maxFileSize: 10 * 1024 * 1024 }, // 10 MB
});

// ------ Health API -------
// options example with own readyness function

let isReady = false;

setTimeout(() => {
	isReady = true;
}, 5000);

function readyPromise(): Promise<boolean> {
	return new Promise((resolve, reject) => {
		if (isReady) {
			resolve(true);
		} else {
			reject(false);
		}
	});
}

// turn on API DOC creation
app.apiDoc = "/api/doc";

// OpenAPI 3.1 JSON (e.g. for Swagger UI, Postman or client generators)
app.openApi = "/api/openapi.json";
app.openApiInfo = { title: "koa-micro-ts example", version: "1.0.0" };
// Swagger UI for the OpenAPI document (needs: npm install swagger-ui-dist)
app.swaggerUi = "/api/swagger";

// enable helpth endpoint (defaults to /health)
app.health({
	livePath: "/liveness",
	readyPath: "/readyness",
	isReady: readyPromise,
});

app.stats();

// readyness alternative:
// ----------------------
// you could also just set app.ready to true as soon as your appo is ready:
//
// setTimeout(() => {
//   app.ready = true;
// }, 5000);

// app.health({
//   livePath: '/liveness',
//   readyPath: '/readyness'
// });

// --------------- END HEALTH

// enable helmet (optional)
app.helmet();

// enable cors (optional)
app.cors();

// catch uncatched errors - must be 'used' before adding routes
// app.catchErrors();

// using router
const router: any = app.newRouter();

router.get("/route", (ctx: Application.Context, next: Application.Next) => {
	ctx.body = "OK from static route";
});

router.get("/route2", (ctx: Application.Context, next: Application.Next) => {
	ctx.body = "This is static route 2";
});

app.useRouter(router);

// get command line arguments with alias (example) - see docs
app.parseArgs({
	v: "verbose", // alias - alternative arg
});

// using autoRoute: use all routes in path /routes and mount it to /api/v1
const main = async () => {
	await app.autoRoute(path.join(__dirname, "/routes"), "/api/v1");

	// set up static server (optional)
	app.static(path.join(__dirname, "/public"));
	app.apiHistoryFallback({ ignore: ["/api"] });

	// gracefull shutdown (optional)
	app.gracefulShutdown({
		finally: () => {
			console.log();
			app.log.info("Server gracefully terminated");
		},
	});

	await app.start(3000);
	app.log.info("Server started");
	app.log.note("---------------------------------");
	app.log.note("Port: 3000");
	app.log.note(`Mode: ${app.development ? "Development" : "Production"}`);
	app.log.note("---------------------------------");
};

main();
