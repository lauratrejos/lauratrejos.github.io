import { escapeHtml } from './render.js';
import { srcsetFor } from './images.js';

const MIME = { avif: 'image/avif', webp: 'image/webp', jpeg: 'image/jpeg' };

/**
 * Construye un <picture> con AVIF + WebP + JPEG, srcset/sizes y
 * width/height reales (CLS = 0). `processed` viene de images.js.
 */
export function renderPicture({ processed, alt, sizes = '100vw', loading = 'lazy', className = '' }) {
  const jpegVariants = processed.variants.jpeg;
  const fallback = jpegVariants[jpegVariants.length - 1];

  const sources = ['avif', 'webp']
    .map((fmt) => `<source type="${MIME[fmt]}" srcset="${srcsetFor(processed.variants[fmt])}" sizes="${escapeHtml(sizes)}">`)
    .join('\n    ');

  return `<picture${className ? ` class="${escapeHtml(className)}"` : ''}>
    ${sources}
    <img src="${fallback.url}" srcset="${srcsetFor(jpegVariants)}" sizes="${escapeHtml(sizes)}"
      width="${processed.width}" height="${processed.height}"
      alt="${escapeHtml(alt)}" loading="${loading}" decoding="async">
  </picture>`;
}
