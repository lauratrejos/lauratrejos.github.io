// Todo el contenido de proyectos sale de la carpeta proyectos/. La propia
// estructura de carpetas es la configuración (ver proyectos/LEEME.md):
//
//   proyectos/
//     foto/
//       1 Conciertos/                    ← categoría; el número fija el orden
//         01 delirio-kururu-razzmatazz/  ← proyecto; el número fija el orden
//           project.md                   ← titulo, subtitulo, cover
//           cover.jpg
//           01.jpg 02.jpg ...            ← galería = el resto de imágenes
//     produ/
//       01 the-big-cigar/
//         project.md                     ← titulo, tipo, cargo, video
//         cover.jpg
//
// El número inicial ("1 ", "01-", "3.") solo ordena: no sale en la web ni
// en la URL. Sin número, va detrás en orden alfabético.
import { readFile, readdir, access } from 'node:fs/promises';
import path from 'node:path';
import { placeholderJpeg } from './placeholder.js';
import { ContentError } from './content.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
export const PROYECTOS_DIR = path.join(ROOT, 'proyectos');
const PLACEHOLDER_CACHE = path.join(ROOT, '.cache/placeholder-src');

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tif', '.tiff']);
const VIDEO_FILE_RE = /\.(mp4|webm|mov|m4v|ogv)(\?.*)?$/i;
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const PENDING = 'pendiente de completar';
const YES = new Set(['si', 'sí', 'yes', 'true', '1', 'x']);

export const warnings = [];

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/** "01 Delirio" → { order: 1, name: "Delirio" }; sin número → order Infinity. */
function parseOrdered(folderName) {
  const m = folderName.match(/^(\d+)[\s._-]+(.+)$/);
  return m ? { order: Number(m[1]), name: m[2].trim() } : { order: Infinity, name: folderName.trim() };
}

/** URL segura ("Todos tan nadie copy" → "todos-tan-nadie-copy"). */
export function slugify(name) {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function subfolders(dir) {
  if (!(await exists(dir))) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('_'))
    .map((e) => ({ folder: e.name, ...parseOrdered(e.name) }))
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'es'));
}

function parseFrontmatter(raw) {
  const m = raw.replace(/^﻿/, '').match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
  const data = {};
  if (!m) return data;
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i === -1) continue;
    data[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return data;
}

/** Primer valor no vacío ni "Pendiente de completar" entre varias claves. */
function field(data, ...keys) {
  for (const k of keys) {
    const v = (data[k] || '').trim();
    if (v && v.toLowerCase() !== PENDING) return v;
  }
  return '';
}

async function ensurePlaceholder(key, title) {
  const dest = path.join(PLACEHOLDER_CACHE, key, 'cover.jpg');
  if (await exists(dest)) return dest;
  const buf = await placeholderJpeg({ seedKey: key, seedIndex: 0, label: `${title}\n(falta la foto de cover)` });
  const { mkdir, writeFile } = await import('node:fs/promises');
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, buf);
  return dest;
}

const naturalSort = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/** Interpreta el campo `video`: YouTube, Vimeo, URL directa o fichero de la carpeta. */
async function parseVideo(value, dir, label) {
  if (!value) return null;
  const yt =
    value.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/) ||
    (YOUTUBE_ID_RE.test(value) && !VIDEO_FILE_RE.test(value) ? [null, value] : null);
  if (yt) return { kind: 'youtube', src: yt[1] };
  const vimeo = value.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeo) return { kind: 'vimeo', src: vimeo[1] };
  if (/^https?:\/\//i.test(value)) {
    if (!VIDEO_FILE_RE.test(value)) warnings.push(`${label}: "video" no es YouTube, Vimeo ni un .mp4/.webm — se intentará reproducir tal cual.`);
    return { kind: 'url', src: value };
  }
  const local = path.join(dir, value);
  if (!(await exists(local))) throw new ContentError(`${label}: el vídeo "${value}" no está en la carpeta del proyecto.`);
  return { kind: 'file', path: local };
}

async function loadProject({ dir, relDir, defaultTitle, slug, isProdu, category }) {
  const mdPath = path.join(dir, 'project.md');
  const data = (await exists(mdPath)) ? parseFrontmatter(await readFile(mdPath, 'utf8')) : {};
  const label = `${relDir}/project.md`;
  const title = field(data, 'titulo', 'título', 'title') || defaultTitle;

  const files = (await readdir(dir, { withFileTypes: true }))
    .filter((e) => e.isFile() && IMAGE_EXT.has(path.extname(e.name).toLowerCase()))
    .map((e) => e.name)
    .sort(naturalSort);

  // Cover: el fichero que diga el .md, o si no, el que se llame "cover.*".
  const coverField = field(data, 'cover', 'portada');
  let coverFile = coverField && files.find((f) => f.toLowerCase() === coverField.toLowerCase());
  if (coverField && !coverFile) warnings.push(`${relDir}: no existe "${coverField}" — se usa la primera foto como portada.`);
  if (!coverFile) coverFile = files.find((f) => /^cover\./i.test(f));
  // Sin portada propia: se usa la primera imagen de la carpeta. En produ es
  // la única que hay; en foto sigue saliendo también en la galería.
  const coverInGallery = !coverFile;
  if (!coverFile) coverFile = files[0];

  const assetKey = `${isProdu ? 'produ' : category}/${slug}`;
  let cover;
  if (coverFile) {
    cover = { path: path.join(dir, coverFile), isPlaceholder: false };
  } else {
    warnings.push(`${relDir}: sin foto de cover — se usa un placeholder.`);
    cover = { path: await ensurePlaceholder(assetKey, title), isPlaceholder: true };
  }

  const gallery = isProdu
    ? []
    : files
        .filter((f) => coverInGallery || f !== coverFile)
        .map((f, i) => ({ path: path.join(dir, f), isPlaceholder: false, alt: `${title} — ${String(i + 1).padStart(2, '0')}` }));

  return {
    slug,
    assetKey,
    folder: relDir,
    title,
    subtitle: field(data, 'subtitulo', 'subtítulo', 'subtitle'),
    categories: isProdu ? ['produ'] : [category],
    isProdu,
    tipo: field(data, 'tipo'),
    cargo: field(data, 'cargo'),
    video: isProdu ? await parseVideo(field(data, 'video'), dir, label) : null,
    inicio: YES.has(field(data, 'inicio').toLowerCase()),
    cover,
    gallery,
    hasRealCover: !cover.isPlaceholder,
  };
}

/** Lee proyectos/ entero → { categorias, projects } (projects: foto en orden de categoría, luego produ). */
export async function loadContent() {
  if (!(await exists(PROYECTOS_DIR))) throw new ContentError('falta la carpeta proyectos/.');
  const categorias = [];
  const projects = [];

  for (const cat of await subfolders(path.join(PROYECTOS_DIR, 'foto'))) {
    const slug = slugify(cat.name);
    if (categorias.some((c) => c.slug === slug)) throw new ContentError(`proyectos/foto: dos categorías se llaman "${cat.name}".`);
    categorias.push({ slug, titulo: cat.name, orden: categorias.length + 1 });
    const seen = new Set();
    for (const p of await subfolders(path.join(PROYECTOS_DIR, 'foto', cat.folder))) {
      const pslug = slugify(p.name);
      if (seen.has(pslug)) throw new ContentError(`proyectos/foto/${cat.folder}: dos proyectos dan la misma dirección web (${pslug}) — renombra una carpeta.`);
      seen.add(pslug);
      projects.push(await loadProject({
        dir: path.join(PROYECTOS_DIR, 'foto', cat.folder, p.folder),
        relDir: `proyectos/foto/${cat.folder}/${p.folder}`,
        defaultTitle: p.name,
        slug: pslug,
        isProdu: false,
        category: slug,
      }));
    }
  }

  const seenProdu = new Set();
  for (const p of await subfolders(path.join(PROYECTOS_DIR, 'produ'))) {
    const pslug = slugify(p.name);
    if (seenProdu.has(pslug)) throw new ContentError(`proyectos/produ: dos proyectos dan la misma dirección web (${pslug}) — renombra una carpeta.`);
    seenProdu.add(pslug);
    projects.push(await loadProject({
      dir: path.join(PROYECTOS_DIR, 'produ', p.folder),
      relDir: `proyectos/produ/${p.folder}`,
      defaultTitle: p.name,
      slug: pslug,
      isProdu: true,
    }));
  }

  return { categorias, projects };
}
