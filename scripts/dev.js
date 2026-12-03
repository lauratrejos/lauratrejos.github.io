// Servidor de desarrollo sin dependencias: sirve dist/, reconstruye al
// detectar cambios en content/, assets/, src/ o scripts/, y recarga el
// navegador vía Server-Sent Events (sin websockets, sin librerías).
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { watch } from 'node:fs';
import path from 'node:path';
import { build } from './build.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PORT = process.env.PORT || 5173;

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

const RELOAD_SNIPPET = `
<script>
(() => {
  const es = new EventSource('/__dev-reload');
  es.onmessage = (e) => { if (e.data === 'reload') location.reload(); };
})();
</script>`;

let clients = [];
let building = false;
let queued = false;

async function rebuild(reason) {
  if (building) {
    queued = true;
    return;
  }
  building = true;
  const t0 = Date.now();
  try {
    // clean:false → build incremental: no borra dist/ en cada guardado,
    // así la caché de imágenes (sharp) sigue sirviendo de disco y el
    // reload tras un cambio de contenido/CSS es casi instantáneo.
    await build({ clean: false });
    console.log(`[dev] rebuild ok (${reason}) en ${Date.now() - t0}ms`);
    for (const res of clients) res.write('data: reload\n\n');
  } catch (err) {
    console.error(`[dev] error de build (${reason}):`, err.message);
  } finally {
    building = false;
    if (queued) {
      queued = false;
      rebuild('encolado');
    }
  }
}

function serveFile(req, res, filePath) {
  const ext = path.extname(filePath);
  const type = MIME[ext] || 'application/octet-stream';

  if (ext === '.html') {
    const stream = createReadStream(filePath, 'utf8');
    let html = '';
    stream.on('data', (chunk) => (html += chunk));
    stream.on('end', () => {
      const withReload = html.replace('</body>', `${RELOAD_SNIPPET}</body>`);
      res.writeHead(200, { 'Content-Type': type });
      res.end(withReload);
    });
    return;
  }

  res.writeHead(200, { 'Content-Type': type });
  createReadStream(filePath).pipe(res);
}

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/__dev-reload') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write('\n');
    clients.push(res);
    req.on('close', () => {
      clients = clients.filter((c) => c !== res);
    });
    return;
  }

  let pathname = decodeURIComponent(url.pathname);
  let filePath = path.join(DIST, pathname);

  if (pathname.endsWith('/') || !path.extname(pathname)) {
    filePath = path.join(DIST, pathname, 'index.html');
  }

  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    const notFound = path.join(DIST, '404.html');
    if (existsSync(notFound)) {
      res.writeHead(404);
      serveFile(req, res, notFound);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 — no encontrado');
    }
    return;
  }

  serveFile(req, res, filePath);
});

function watchDir(dir) {
  if (!existsSync(dir)) return;
  watch(dir, { recursive: true }, (_event, filename) => {
    if (!filename) return;
    rebuild(filename);
  });
}

await rebuild('inicial');

server.listen(PORT, () => {
  console.log(`\nDev server → http://localhost:${PORT}\n`);
  // Nota: solo contenido/assets/CSS/JS recargan en caliente. Si tocas algo
  // en scripts/ (build.js, plantillas, librerías) hay que reiniciar `npm
  // run dev` — el módulo ya está importado en memoria.
  for (const dir of ['content', 'assets', 'src', 'proyectos']) {
    watchDir(path.join(ROOT, dir));
  }
});
