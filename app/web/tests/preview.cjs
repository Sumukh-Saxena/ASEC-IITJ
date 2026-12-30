const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(process.env.ASEC_WEB_DIST || path.join(__dirname, '../dist'));
const port = Number(process.env.ASEC_WEB_TEST_PORT || 8767);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
let revision = 0;

createServer(async (request, response) => {
  const url = new URL(request.url, `http://localhost:${port}`);
  if (request.method === 'POST' && url.pathname === '/update-fixture') {
    revision += 1;
    response.writeHead(204).end();
    return;
  }
  if (url.pathname === '/app/push-config.js') {
    response.writeHead(200, { 'Content-Type': 'text/javascript' }).end('self.ASEC_FIREBASE = null;');
    return;
  }
  if (url.pathname === '/app/runtime.json') {
    response.writeHead(200, { 'Content-Type': 'application/json' }).end('{"firebase":null}');
    return;
  }
  if (url.pathname === '/app/auth/google/start' && request.method === 'POST') {
    if (request.headers['x-asec-web'] !== '1') {
      response.writeHead(403).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      authorize_url: 'https://accounts.google.com/o/oauth2/v2/auth?state=synthetic',
    }));
    return;
  }
  if (url.pathname === '/me') {
    response.writeHead(401, { 'Content-Type': 'application/json' }).end('{"error":{"code":"UNAUTHENTICATED"}}');
    return;
  }
  if (!url.pathname.startsWith('/app/')) {
    response.writeHead(404).end();
    return;
  }
  const asset = url.pathname.slice('/app/'.length);
  const file = path.resolve(root, path.extname(asset) ? asset : 'index.html');
  try {
    if (!file.startsWith(root + path.sep)) throw new Error('Invalid path');
    let body = await readFile(file);
    if (file.endsWith('.html')) body = body.toString().replaceAll('__ASEC_ROOT__', '/app/');
    if (file.endsWith('sw.js')) body = `${body}\n/* Fixture revision ${revision} */`;
    response.writeHead(200, {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    }).end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(port, 'localhost');
