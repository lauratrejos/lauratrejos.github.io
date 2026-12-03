// Sirve dist/ tal cual, sin recarga en caliente ni nada añadido: para
// comprobar en local exactamente lo que vería GitHub Pages tras un deploy.
// No reconstruye nada — ejecuta antes `npm run build`.
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PORT = process.env.PORT || 4173;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.svg': 'image/svg+xml',
};

if (!existsSync(DIST)) {
  console.error(`\nNo existe dist/ — ejecuta "npm run build" primero.\n`);
  process.exit(1);
}

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let pathname = decodeURIComponent(url.pathname);
  let filePath = path.join(DIST, pathname);

  if (pathname.endsWith('/') || !path.extname(pathname)) {
    filePath = path.join(DIST, pathname, 'index.html');
  }

  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    const notFound = path.join(DIST, '404.html');
    if (existsSync(notFound)) {
      res.writeHead(404);
      createReadStream(notFound).pipe(res);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 — no encontrado');
    }
    return;
  }

  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  createReadStream(filePath).pipe(res);
});

server.listen(PORT, () => {
  console.log(`\nPreview de producción (réplica de dist/) → http://localhost:${PORT}\n`);
});
