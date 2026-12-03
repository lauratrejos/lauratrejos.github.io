// Pipeline de imágenes: genera variantes responsive (AVIF + WebP + JPEG) y
// extrae las dimensiones reales de cada original para poder volcarlas al
// HTML (width/height, aspect-ratio) y así mantener CLS = 0.
import { mkdir, readFile, writeFile, stat, copyFile, open } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';

export const WIDTHS = [480, 960, 1440, 1920, 2560];
const MAX_WIDTH = WIDTHS.at(-1);
const FORMATS = ['avif', 'webp', 'jpeg'];
const QUALITY = { avif: 55, webp: 72, jpeg: 78 };

// Clave = huella del CONTENIDO de la foto (tamaño exacto + primeros y
// últimos 64 KB). Ni la carpeta, ni el nombre, ni la fecha cuentan: mover un
// proyecto, cambiarlo de categoría, renombrar una foto o descargar el repo
// de nuevo (GitHub Actions, otro ordenador) no obliga a reprocesarla; las
// variantes ya generadas se copian/renombran al sitio nuevo. Editar la foto
// sí cambia su contenido, así que se reprocesa.
const CHUNK = 64 * 1024;
export async function cacheKeyFor(srcPath, size) {
  const fh = await open(srcPath, 'r');
  try {
    const head = Buffer.alloc(Math.min(CHUNK, size));
    await fh.read(head, 0, head.length, 0);
    const tail = Buffer.alloc(Math.min(CHUNK, size));
    await fh.read(tail, 0, tail.length, Math.max(0, size - CHUNK));
    return createHash('sha1').update(`${size}:`).update(head).update(tail).digest('hex').slice(0, 16);
  } finally {
    await fh.close();
  }
}
/** Coloca las variantes ya generadas en outDir con el nombre de la foto actual. */
async function relocateVariants(cached, outDir, outPublicBase, base) {
  const distRoot = outDir.slice(0, outDir.length - path.normalize(outPublicBase).length);
  const variants = {};
  for (const [format, list] of Object.entries(cached.variants)) {
    variants[format] = [];
    for (const v of list) {
      const name = `${base}-${v.width}${path.extname(v.url)}`;
      const url = `${outPublicBase}/${name}`;
      if (url !== v.url) {
        const from = path.join(distRoot, v.url);
        if (!existsSync(from)) return null;
        await mkdir(outDir, { recursive: true });
        await copyFile(from, path.join(outDir, name));
      }
      variants[format].push({ width: v.width, url });
    }
  }
  return { ...cached, variants };
}

/**
 * Procesa una imagen origen y escribe sus variantes en outDir.
 * Devuelve { width, height, variants: { [format]: [{width, url}] } }.
 * Usa una caché en disco (.cache/images.json) para no reprocesar imágenes
 * sin cambios entre builds (clave: huella del contenido, ver cacheKeyFor).
 */
function variantsExistOnDisk(variants, outDir) {
  return Object.values(variants)
    .flat()
    .every((v) => existsSync(path.join(outDir, path.basename(v.url))));
}

export async function processImage({ srcPath, outDir, outPublicBase, cache, stats, label }) {
  const st = await stat(srcPath);
  const key = await cacheKeyFor(srcPath, st.size);
  const base = path.parse(srcPath).name;

  // La caché en disco solo registra que YA procesamos este origen; si el
  // build limpió dist/ (o el destino cambió) los ficheros físicos pueden
  // no existir. Sin esta comprobación, un build "en caché" produciría
  // HTML que apunta a imágenes inexistentes.
  // Entradas generadas con ajustes anteriores (variantes por encima del
  // tope actual) se descartan y la foto se reprocesa.
  if (cache.has(key) && Object.values(cache.get(key).variants).flat().some((v) => v.width > MAX_WIDTH)) {
    cache.delete(key);
  }
  if (cache.has(key)) {
    const cached = cache.get(key);
    // Ojo: además de existir los ficheros, las URLs guardadas tienen que
    // apuntar a ESTA carpeta (si el proyecto se movió, se reescriben abajo).
    const samePlace = Object.values(cached.variants).flat().every((v) => v.url.startsWith(`${outPublicBase}/${base}-`));
    if (samePlace && variantsExistOnDisk(cached.variants, outDir)) {
      if (stats) stats.reused++;
      return cached;
    }
    const moved = await relocateVariants(cached, outDir, outPublicBase, base);
    if (moved) {
      cache.set(key, moved);
      if (stats) stats.reused++;
      return moved;
    }
  }
  if (stats) stats.processed++;
  const t0 = Date.now();
  if (label) process.stdout.write(`  procesando ${label} ... `);

  await mkdir(outDir, { recursive: true });
  const meta = await sharp(srcPath).metadata();
  const { width, height } = meta;
  if (!width || !height) {
    throw new Error(`No se pudieron leer las dimensiones de ${srcPath}`);
  }

  // Nunca por encima de MAX_WIDTH (la web no muestra nada más grande y un
  // AVIF de 6000px tarda decenas de segundos) ni upscale: si el original es
  // más pequeño que el último breakpoint, su propio ancho es la variante mayor.
  const largest = Math.min(width, MAX_WIDTH);
  const targetWidths = WIDTHS.filter((w) => w < largest);
  targetWidths.push(largest);

  // Se decodifica el original UNA vez (ya reducido a `largest`) y todas las
  // variantes salen de ese buffer, en paralelo.
  const master = await sharp(srcPath).resize({ width: largest, withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
  const fromMaster = () => sharp(master.data, { raw: master.info });

  const variants = Object.fromEntries(FORMATS.map((f) => [f, []]));
  await Promise.all(
    FORMATS.flatMap((format) =>
      targetWidths.map(async (w) => {
        const fileName = `${base}-${w}.${format === 'jpeg' ? 'jpg' : format}`;
        const pipeline = fromMaster().resize({ width: w });
        if (format === 'avif') await pipeline.avif({ quality: QUALITY.avif, effort: 3 }).toFile(path.join(outDir, fileName));
        else if (format === 'webp') await pipeline.webp({ quality: QUALITY.webp }).toFile(path.join(outDir, fileName));
        else await pipeline.jpeg({ quality: QUALITY.jpeg, mozjpeg: true }).toFile(path.join(outDir, fileName));
        variants[format].push({ width: w, url: `${outPublicBase}/${fileName}` });
      })
    )
  );
  for (const f of FORMATS) variants[f].sort((a, b) => a.width - b.width);
  if (label) console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);

  const result = { width, height, aspectRatio: width / height, variants };
  cache.set(key, result);
  return result;
}

export async function loadCache(cachePath) {
  try {
    const raw = await readFile(cachePath, 'utf8');
    return new Map(Object.entries(JSON.parse(raw)));
  } catch {
    return new Map();
  }
}

export async function saveCache(cachePath, cache) {
  await mkdir(path.dirname(cachePath), { recursive: true });
  await writeFile(cachePath, JSON.stringify(Object.fromEntries(cache), null, 0));
}

/** Construye el atributo srcset para un formato dado. */
export function srcsetFor(variantList) {
  return variantList.map((v) => `${v.url} ${v.width}w`).join(', ');
}
