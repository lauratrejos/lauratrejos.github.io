// Build único, sin framework: lee content/ + projects/, procesa imágenes
// con sharp, calcula los layouts (mosaico balanceado, collage justificado)
// y escribe HTML estático + assets en dist/.
import { rm, rmdir, mkdir, cp, writeFile, readdir, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { loadSite, loadMarkdownPage, ContentError } from './lib/content.js';
import { loadContent, warnings as projectWarnings } from './lib/projects.js';
import { processImage, loadCache, saveCache } from './lib/images.js';
import { placeholderJpeg } from './lib/placeholder.js';
import { renderPicture } from './lib/picture.js';
import { distributeColumns } from './lib/masonry.js';
import { justifyRows } from './lib/justified.js';
import { layout } from './templates/layout.js';
import { escapeHtml } from './lib/render.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ASSETS = path.join(ROOT, 'assets');
const CACHE_PATH = path.join(ROOT, '.cache/images.json');

async function writePage(relDir, html) {
  const dir = path.join(DIST, relDir);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'index.html'), html);
}

// Borra dist/ para un build "limpio" — PERO conserva assets/img/: ahí
// viven las fotos ya procesadas (AVIF/WebP/JPEG), caras de generar y que
// no cambian la mayoría de las veces. processImage() reconoce cada foto por
// su contenido (ver images.js), así que solo se procesan las nuevas o
// editadas. Lo barato (HTML/CSS/JS/fuentes/vídeo) se regenera entero en
// cada build, y lo que sobre en assets/img/ lo quita pruneImages() al final.
async function cleanDist() {
  if (!existsSync(DIST)) return;
  for (const entry of await readdir(DIST, { withFileTypes: true })) {
    if (entry.name !== 'assets') {
      await rm(path.join(DIST, entry.name), { recursive: true, force: true });
      continue;
    }
    const assetsDir = path.join(DIST, 'assets');
    for (const asset of await readdir(assetsDir, { withFileTypes: true })) {
      if (asset.name === 'img') continue;
      await rm(path.join(assetsDir, asset.name), { recursive: true, force: true });
    }
  }
}

async function copyStatic() {
  await cp(path.join(ROOT, 'src/css'), path.join(DIST, 'css'), { recursive: true });
  await cp(path.join(ROOT, 'src/js'), path.join(DIST, 'js'), { recursive: true });
  await mkdir(path.join(DIST, 'assets'), { recursive: true });
  await cp(path.join(ASSETS, 'fonts'), path.join(DIST, 'assets/fonts'), { recursive: true });
}

const BROKEN_FALLBACK_DIR = path.join(ROOT, '.cache/placeholder-src/_broken');
const brokenWarnings = [];
const imageStats = { reused: 0, processed: 0 };
// URLs de todas las variantes que usa ESTE build: lo demás en
// dist/assets/img/ es de proyectos borrados, movidos o fotos editadas.
const usedImages = new Set();

async function processInto(srcPath, publicDir, cache, label) {
  const processed = await processIntoRaw(srcPath, publicDir, cache, label);
  for (const v of Object.values(processed.variants).flat()) usedImages.add(v.url);
  return processed;
}

/**
 * Quita de dist/assets/img/ las variantes que ya no usa ninguna página, y de
 * la caché las entradas que apuntan a ellas. Sin esto se acumulan para
 * siempre: GitHub Actions guarda dist/assets/img entre publicaciones y
 * acabarían subiéndose a la web (y comiéndose el límite de 1 GB de Pages).
 */
async function pruneImages(cache) {
  const imgRoot = path.join(DIST, 'assets/img');
  let removed = 0;
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
        if (!(await readdir(full)).length) await rmdir(full);
      } else {
        const url = '/' + path.relative(DIST, full).split(path.sep).join('/');
        if (!usedImages.has(url)) {
          await rm(full);
          removed++;
        }
      }
    }
  }
  if (existsSync(imgRoot)) await walk(imgRoot);
  for (const [key, entry] of cache) {
    if (!Object.values(entry.variants).flat().every((v) => usedImages.has(v.url))) cache.delete(key);
  }
  return removed;
}

async function processIntoRaw(srcPath, publicDir, cache, label) {
  const outDir = path.join(DIST, 'assets/img', publicDir);
  const outPublicBase = `/assets/img/${publicDir}`;
  try {
    return await processImage({ srcPath, outDir, outPublicBase, cache, stats: imageStats, label });
  } catch (err) {
    // Un fichero descargado a medias no debe tirar todo el build: se avisa
    // fuerte y se sustituye por un placeholder solo para esa imagen.
    brokenWarnings.push(`${label || srcPath}: ${err.message}`);
    await mkdir(BROKEN_FALLBACK_DIR, { recursive: true });
    const fallbackSrc = path.join(BROKEN_FALLBACK_DIR, `${path.basename(publicDir)}-${path.basename(srcPath, path.extname(srcPath))}.jpg`);
    if (!existsSync(fallbackSrc)) {
      // Idempotente a propósito: si dos builds corren a la vez (dev.js +
      // uno manual — no lo hagas, pero por si acaso) no se pisan la
      // escritura del mismo fallback a medio camino.
      const buf = await placeholderJpeg({ seedKey: srcPath, seedIndex: 0, label: `Fichero dañado\n(sustituir la foto)` });
      await writeFile(fallbackSrc, buf);
    }
    return processImage({ srcPath: fallbackSrc, outDir, outPublicBase, cache, stats: imageStats });
  }
}

export async function build({ clean = true } = {}) {
  const t0 = Date.now();
  usedImages.clear(); // dev.js reutiliza este módulo entre rebuilds
  if (clean) await cleanDist();
  await mkdir(DIST, { recursive: true });
  await copyStatic();

  const cache = await loadCache(CACHE_PATH);

  const site = await loadSite();
  // GitHub Pages: dominio propio (si no hay dominio, las rutas absolutas
  // del sitio -/foto/, /css/...- solo funcionan en la raíz del dominio,
  // no en usuario.github.io/repo/) + .nojekyll para que no procese dist/
  // con el procesador de Jekyll (ignoraría carpetas que empiezan por "_").
  if (site.domain) await writeFile(path.join(DIST, 'CNAME'), site.domain);
  await writeFile(path.join(DIST, '.nojekyll'), '');
  const about = await loadMarkdownPage('about.md');
  const contact = await loadMarkdownPage('contact.md');
  const { categorias: allCategorias, projects } = await loadContent();

  const fotoProjects = projects.filter((p) => !p.isProdu);
  const produProjects = projects.filter((p) => p.isProdu);

  // ---- Procesa portada + galería de cada proyecto ----
  for (const p of projects) {
    p._cover = await processInto(p.cover.path, `projects/${p.assetKey}`, cache, `${p.folder}/cover`);
    p._gallery = [];
    for (const g of p.gallery) {
      p._gallery.push({
        ...(await processInto(g.path, `projects/${p.assetKey}`, cache, `${p.folder}/${path.basename(g.path)}`)),
        alt: g.alt,
      });
    }
    // Vídeo descargado: se copia junto al resto de assets.
    if (p.video?.kind === 'file') {
      const rel = `assets/video/${p.assetKey}`;
      await mkdir(path.join(DIST, rel), { recursive: true });
      await copyFile(p.video.path, path.join(DIST, rel, path.basename(p.video.path)));
      p.video = { kind: 'file', src: `/${rel}/${encodeURIComponent(path.basename(p.video.path))}` };
    }
  }

  // ---- Categorías: portada = primer proyecto de esa categoría. Una
  // categoría aún sin proyectos no rompe el build: se avisa y se oculta. ----
  const categorias = [];
  for (const cat of allCategorias) {
    const first = fotoProjects.find((p) => p.categories.includes(cat.slug));
    if (!first) {
      projectWarnings.push(`categoría "${cat.titulo}" vacía — no se muestra hasta que tenga algún proyecto.`);
      continue;
    }
    cat._cover = first._cover;
    categorias.push(cat);
  }

  // ---- Home: slideshow = proyectos de foto marcados con "inicio: si"; si
  // no hay ninguno marcado, el primer proyecto de cada categoría. ----
  let slideshowProjects = fotoProjects.filter((p) => p.inicio);
  if (!slideshowProjects.length) {
    slideshowProjects = categorias.map((c) => fotoProjects.find((p) => p.categories.includes(c.slug)));
  }

  // ---- About: retrato ----
  const aboutRetrato = await processInto(path.join(ASSETS, 'img/about', about.retrato), 'about', cache, 'about/retrato');

  const prunedImages = await pruneImages(cache);
  await saveCache(CACHE_PATH, cache);

  // ---------------- Páginas ----------------
  await writePage('', renderHome({ site, slideshowProjects, produProjects, categorias }));
  await writePage('foto', renderFotoCategorias({ site, categorias }));
  for (const cat of categorias) {
    const proyectosDeCategoria = fotoProjects.filter((p) => p.categories.includes(cat.slug));
    await writePage(`foto/${cat.slug}`, renderListado({ site, categorias, cat, proyectos: proyectosDeCategoria, kind: 'foto' }));
    for (const proyecto of proyectosDeCategoria) {
      await writePage(`foto/${cat.slug}/${proyecto.slug}`, renderFotoProyecto({ site, categorias, cat, proyecto, fotoProjects, proyectosDeCategoria }));
    }
  }
  await writePage('produ', renderListado({ site, categorias, produProjects, kind: 'produ' }));
  for (const p of produProjects) {
    await writePage(`produ/${p.slug}`, renderListado({ site, categorias, produProjects, kind: 'produ', autoOpenSlug: p.slug }));
  }
  await writePage('about', renderAbout({ site, categorias, about, aboutRetrato }));
  await writePage('contact', renderContact({ site, categorias, contact }));

  const ms = Date.now() - t0;
  console.log(`\nBuild completo en ${ms}ms → dist/`);
  console.log(`  ${categorias.length} categorías, ${fotoProjects.length} proyectos de foto, ${produProjects.length} producciones.`);
  const placeholderCount = projects.filter((p) => p.cover.isPlaceholder).length;
  const realCount = projects.reduce((n, p) => n + p.gallery.length + 1, 0) - placeholderCount;
  console.log(`  imágenes reales: ${realCount} · covers pendientes (placeholder): ${placeholderCount}`);
  console.log(`  procesado sharp: ${imageStats.processed} nueva(s)/cambiada(s) · ${imageStats.reused} reutilizada(s) de dist/assets/img`);
  if (prunedImages) console.log(`  limpieza: ${prunedImages} variante(s) que ya no usa ninguna página, borradas de dist/assets/img`);
  if (projectWarnings.length) {
    console.log(`\n  avisos de contenido:`);
    for (const w of projectWarnings) console.log(`    · ${w}`);
  }
  if (brokenWarnings.length) {
    console.log(`\n  aviso: ${brokenWarnings.length} fichero(s) dañado(s), sustituidos por placeholder — sustituye esas fotos por una copia buena:`);
    for (const w of brokenWarnings) console.log(`    · ${w}`);
  }
}

// ==================== Renderers de página ====================

/** Slideshow de portadas: la primera visible, el resto entra al pasar el ratón. */
function homeSlidesHtml(projects) {
  return projects
    .map((p, i) => {
      // Variante de ~1920px: de sobra para medio viewport y mucho más ligera que el original.
      const jpeg = p._cover.variants.jpeg;
      const src = (jpeg.find((v) => v.width >= 1920) || jpeg.at(-1)).url;
      return `<img class="home-slide${i === 0 ? ' is-active' : ''}" src="${src}" alt="" loading="${i === 0 ? 'eager' : 'lazy'}" decoding="async">`;
    })
    .join('\n');
}

function renderHome({ site, slideshowProjects, produProjects, categorias }) {
  const bodyHtml = `
    <div class="home-split" id="homeSplit">
      <a class="home-split__panel home-split__panel--foto" href="/foto/" data-panel="foto">
        <div class="home-split__media home-slideshow">${homeSlidesHtml(slideshowProjects)}</div>
        <h2 class="home-split__title">Fotografía</h2>
      </a>
      <a class="home-split__panel home-split__panel--produ" href="/produ/" data-panel="produ">
        <div class="home-split__media home-slideshow">${homeSlidesHtml(produProjects)}</div>
        <h2 class="home-split__title">Producción</h2>
      </a>
    </div>`;
  return layout({
    site,
    title: site.meta.title,
    nav: { home: true },
    categorias,
    pageClass: 'route-home',
    bodyHtml,
    extraHead: '<script src="/js/home.js" type="module"></script>',
  });
}

function renderFotoCategorias({ site, categorias }) {
  const tiles = categorias
    .map(
      (c) => `<a class="tile" href="/foto/${c.slug}/" style="background-image:url('${c._cover.variants.jpeg.at(-1).url}')"
        aria-label="${escapeHtml(c.titulo)}">
        <span class="tile__title">${escapeHtml(c.titulo)}</span>
      </a>`
    )
    .join('\n');
  const bodyHtml = `<div class="tile-grid">${tiles}</div>`;
  return layout({
    site,
    title: `Foto — ${site.wordmark}`,
    nav: { activeItem: 'foto' },
    categorias,
    pageClass: 'route-foto-categorias',
    bodyHtml,
  });
}

function tileInfoHtml(kind, p) {
  const line = (cls, text) => (text ? `<span class="${cls}">${escapeHtml(text)}</span>` : '');
  if (kind === 'foto') {
    return line('mosaic-tile__title', p.title) + line('mosaic-tile__sub', p.subtitle);
  }
  // Produ: título grande en mayúsculas y debajo, pequeños, tipo y cargo.
  return line('mosaic-tile__title', p.title) + line('mosaic-tile__sub', p.tipo) + line('mosaic-tile__sub', p.cargo);
}

/** Texto accesible de una tarjeta: las partes que existan, separadas por " — ". */
function tileLabel(kind, p) {
  const parts = kind === 'foto' ? [p.title, p.subtitle] : [p.title, p.tipo, p.cargo];
  return parts.filter(Boolean).join(' — ');
}

function renderListado({ site, categorias, cat, proyectos, produProjects, kind, autoOpenSlug }) {
  const items = kind === 'foto' ? proyectos : produProjects;
  const columnWidth = 700; // valor de referencia solo para balancear alturas, no se usa como px real
  const columns = distributeColumns(
    items.map((p) => ({ ...p, aspectRatio: p._cover.aspectRatio })),
    { columns: 2, columnWidth }
  );
  const indexOf = new Map(items.map((p, i) => [p.slug, i]));

  const renderTile = (p) => {
    const order = indexOf.get(p.slug);
    const label = tileLabel(kind, p);
    const inner = `
        ${renderPicture({ processed: p._cover, alt: label, sizes: '(min-width: 768px) 50vw, 100vw' })}
        <span class="mosaic-tile__veil" aria-hidden="true"></span>
        <span class="mosaic-tile__info">${tileInfoHtml(kind, p)}</span>`;

    if (kind === 'foto') {
      return `<a class="mosaic-tile" style="order:${order}" href="/foto/${cat.slug}/${p.slug}/" aria-label="${escapeHtml(label)}">${inner}</a>`;
    }
    const videoAttrs = p.video
      ? ` data-video-kind="${p.video.kind}" data-video-src="${escapeHtml(p.video.src)}"`
      : '';
    return `<button type="button" class="mosaic-tile" style="order:${order}" data-produ-trigger data-slug="${escapeHtml(p.slug)}"
      data-title="${escapeHtml(p.title)}" data-tipo="${escapeHtml(p.tipo)}"${videoAttrs}
      aria-label="${escapeHtml(label)} — ${p.video ? 'abre el vídeo' : 'vídeo pendiente'}">${inner}</button>`;
  };

  const colsHtml = columns
    .map((col) => `<div class="masonry-col">${col.map(renderTile).join('\n')}</div>`)
    .join('\n');

  const bodyHtml = `
    <div class="masonry">${colsHtml}</div>
    <div class="produ-modal" id="produModal" role="dialog" aria-modal="true" aria-hidden="true" hidden>
      <div class="produ-modal__veil" data-produ-close></div>
      <div class="produ-modal__card">
        <div class="produ-modal__player" id="produPlayer"></div>
      </div>
      <p class="produ-modal__caption">
        <span class="produ-modal__title" id="produModalTitle"></span>
        <span class="produ-modal__tipo" id="produModalTipo"></span>
      </p>
      <button type="button" class="produ-modal__close" data-produ-close aria-label="Cerrar">&times;</button>
    </div>`;

  const nav = kind === 'foto'
    ? { activeItem: 'foto', fotoSubmenu: 'dropdown', activeCategoria: cat.slug }
    : { activeItem: 'produ' };
  const title = kind === 'foto' ? `${cat.titulo} — Foto — ${site.wordmark}` : `Produ — ${site.wordmark}`;

  return layout({
    site,
    title,
    nav,
    categorias,
    pageClass: kind === 'foto' ? 'route-foto-listado' : 'route-produ',
    bodyHtml,
    extraHead: kind === 'produ'
      ? `<script src="/js/produ-modal.js" type="module"></script>${autoOpenSlug ? `<script>window.__autoOpenProdu=${JSON.stringify(autoOpenSlug)};</script>` : ''}`
      : '',
  });
}

/** Construye las filas justificadas y las traduce a flex-grow=aspectRatio
 * (ver comentario en src/css/collage.css) para que el resultado sea fluido
 * en cualquier ancho de viewport sin recalcular por breakpoint. */
function renderCollageRows(fotos) {
  const rows = justifyRows(
    fotos.map((f, i) => ({ aspectRatio: f.aspectRatio, f, i })),
    { containerWidth: 1704, targetRowHeight: 380, gap: 4 }
  );

  return rows
    .map((row) => {
      // Cada fila escala --collage-row-h por row.scale (ver justified.js):
      // así el alto de fila es irregular (según las fotos reales de esa
      // fila) en vez de repetir siempre la misma altura, conservando el
      // ancho exacto del contenedor a cualquier viewport.
      const scale = row.scale.toFixed(4);
      const itemsHtml = row.items
        .map((it) => {
          const f = it.f;
          const ratio = f.aspectRatio.toFixed(4);
          const style = row.stretched
            ? `flex-grow: ${ratio}; flex-basis: 0;`
            : `flex: 0 0 auto; width: calc(var(--collage-row-h) * var(--row-scale) * ${ratio});`;
          return `<figure class="collage-item" style="${style}" data-index="${it.i}" tabindex="0" role="button"
            aria-label="Ampliar foto ${it.i + 1} de ${fotos.length}">
            ${renderPicture({ processed: f, alt: f.alt, sizes: '40vw', className: 'collage-item__picture' })}
          </figure>`;
        })
        .join('\n');
      return `<div class="collage-row" style="--row-scale: ${scale};">${itemsHtml}</div>`;
    })
    .join('\n');
}

function renderFotoProyecto({ site, categorias, cat, proyecto, proyectosDeCategoria }) {
  const fotos = proyecto._gallery.length ? proyecto._gallery : [proyecto._cover];
  const collageHtml = renderCollageRows(fotos);

  const lightboxData = fotos.map((f, i) => ({
    i,
    full: f.variants.jpeg.at(-1).url,
    avif: f.variants.avif.at(-1).url,
    webp: f.variants.webp.at(-1).url,
    alt: f.alt,
    w: f.width,
    h: f.height,
  }));

  const bodyHtml = `
    ${proyecto.gallery.length ? `<div class="collage" id="collage">${collageHtml}</div>` : `
      <div class="collage collage--cover-only">
        ${renderPicture({ processed: proyecto._cover, alt: proyecto.title, sizes: '100vw', loading: 'eager' })}
      </div>
      <p class="page__content collage__pending-note">Galería pendiente — se completará en cuanto estén las fotos.</p>
    `}
    <p class="project-title" id="projectTitle" aria-hidden="true">${escapeHtml(proyecto.title)}${proyecto.subtitle ? ` - ${escapeHtml(proyecto.subtitle)}` : ''}</p>

    <div class="lightbox" id="lightbox" role="dialog" aria-modal="true" aria-hidden="true" hidden>
      <button type="button" class="lightbox__close" data-lightbox-close aria-label="Cerrar">&times;</button>
      <button type="button" class="lightbox__arrow lightbox__arrow--prev" data-lightbox-prev aria-label="Foto anterior">&#8249;</button>
      <div class="lightbox__stage" id="lightboxStage"></div>
      <button type="button" class="lightbox__arrow lightbox__arrow--next" data-lightbox-next aria-label="Foto siguiente">&#8250;</button>
      <div class="lightbox__zoombar" hidden>
        <span class="lightbox__zoom-icon" aria-hidden="true">&minus;</span>
        <input type="range" class="lightbox__zoom-range" id="lightboxZoom" min="1" max="4" step="0.1" value="1" aria-label="Zoom">
        <span class="lightbox__zoom-icon" aria-hidden="true">&plus;</span>
      </div>
    </div>
    <script>window.__gallery = ${JSON.stringify(lightboxData)};</script>`;

  return layout({
    site,
    title: `${proyecto.title} — ${site.wordmark}`,
    nav: { activeItem: 'foto', fotoSubmenu: 'dropdown', activeCategoria: cat.slug },
    categorias,
    pageClass: 'route-foto-proyecto',
    bodyHtml,
    extraHead: '<script src="/js/lightbox.js" type="module"></script>',
  });
}

function renderAbout({ site, categorias, about, aboutRetrato }) {
  const clientes = (about.clientes || []).map((c) => `<li>${escapeHtml(c)}</li>`).join('');
  const bodyHtml = `
    <div class="page__content about">
      <div class="about__portrait">
        ${renderPicture({ processed: aboutRetrato, alt: 'Retrato de Laura Trejos (placeholder)', sizes: '(min-width: 768px) 45vw, 100vw' })}
      </div>
      <div class="about__body">
        <h1 class="visually-hidden">About</h1>
        ${about.bodyHtml}
        ${clientes ? `<ul class="about__clientes">${clientes}</ul>` : ''}
      </div>
    </div>`;
  return layout({
    site,
    title: `About — ${site.wordmark}`,
    nav: { activeItem: 'about' },
    categorias,
    pageClass: 'route-about',
    bodyHtml,
  });
}

function renderContact({ site, categorias, contact }) {
  const redes = site.redes || {};
  const bodyHtml = `
    <div class="page__content contact">
      ${redes.email ? `<a class="contact__item" href="mailto:${escapeHtml(redes.email)}">${escapeHtml(redes.email)}</a>` : ''}
      ${redes.telefono ? `<a class="contact__item" href="tel:${escapeHtml(redes.telefono.replace(/\s+/g, ''))}">${escapeHtml(redes.telefono)}</a>` : ''}
      ${redes.instagram ? `<a class="contact__item" href="${escapeHtml(redes.instagram)}" target="_blank" rel="noopener">${escapeHtml(redes.instagramHandle || redes.instagram)}</a>` : ''}
      <p class="contact__availability">${escapeHtml(contact.disponibilidad || '')}</p>
    </div>`;
  return layout({
    site,
    title: `Contact — ${site.wordmark}`,
    nav: { activeItem: 'contact' },
    categorias,
    pageClass: 'route-contact',
    bodyHtml,
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  build().catch((err) => {
    if (err instanceof ContentError) {
      console.error(`\nError de contenido: ${err.message}\n`);
    } else {
      console.error(err);
    }
    process.exit(1);
  });
}
