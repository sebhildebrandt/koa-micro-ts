import Router from '@koa/router';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { escapeHtml } from './apiDoc';

// fixed allowlist: no path parameter, so nothing outside these files can be served
const ASSETS: Record<string, string> = {
  'swagger-ui.css': 'text/css; charset=utf-8',
  'swagger-ui-bundle.js': 'application/javascript; charset=utf-8',
  'favicon-32x32.png': 'image/png',
};

const distPath = (): string => {
  try {
    return require('swagger-ui-dist').getAbsoluteFSPath();
  } catch {
    throw new Error("app.swaggerUi needs the optional package 'swagger-ui-dist': npm install swagger-ui-dist");
  }
};

export const swaggerUiRouter = (uiPath: string, specPath: string, title = 'API'): Router => {
  const base = uiPath.replace(/\/+$/, '');
  const dist = distPath();
  const router = new Router();

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="${escapeHtml(base)}/swagger-ui.css">
  <link rel="icon" type="image/png" href="${escapeHtml(base)}/favicon-32x32.png">
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="${escapeHtml(base)}/swagger-ui-bundle.js"></script>
  <script src="${escapeHtml(base)}/init.js"></script>
</body>
</html>
`;
  // separate file instead of an inline script, so a default CSP (script-src 'self') allows it
  const init = `window.ui = SwaggerUIBundle(${JSON.stringify({ url: specPath, dom_id: '#swagger-ui', deepLinking: true })});\n`;

  router.get(base || '/', (ctx) => {
    ctx.type = 'text/html; charset=utf-8';
    ctx.body = html;
  });
  router.get(`${base}/init.js`, (ctx) => {
    ctx.type = 'application/javascript; charset=utf-8';
    ctx.body = init;
  });
  for (const [file, type] of Object.entries(ASSETS)) {
    const content = readFileSync(join(dist, file));
    router.get(`${base}/${file}`, (ctx) => {
      ctx.type = type;
      ctx.set('Cache-Control', 'public, max-age=86400');
      ctx.body = content;
    });
  }
  return router;
};
