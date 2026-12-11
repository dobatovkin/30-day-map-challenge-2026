// Zero-dependency static file server for local development.
// The Mapbox token is URL-restricted to http://localhost:3333, so keep this port.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORT = Number(process.env.PORT) || 3333;
const BASE = '/30-day-map-challenge-2026'; // mirror the GitHub Pages sub-path

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/' ) { res.writeHead(302, { Location: `${BASE}/` }); return res.end(); }
  if (path.startsWith(BASE)) path = path.slice(BASE.length) || '/';
  let file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT) || file.includes(`${ROOT}/node_modules`) || /\/\./.test(file.slice(ROOT.length))) {
    res.writeHead(403); return res.end('Forbidden');
  }
  try {
    if ((await stat(file)).isDirectory()) {
      if (!req.url.split('?')[0].endsWith('/')) { res.writeHead(301, { Location: req.url.replace(/(\?|$)/, '/$1') }); return res.end(); }
      file = join(file, 'index.html');
    }
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found');
  }
}).listen(PORT, () => {
  console.log(`Serving ${ROOT}\n→ http://localhost:${PORT}${BASE}/`);
});
