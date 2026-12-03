import { escapeHtml, classNames } from '../lib/render.js';

// Fuentes que usan todas las páginas: se piden desde el <head>, en paralelo
// con el CSS, en vez de esperar a que el CSS se descargue y se lea. Con
// font-display: block (fonts.css) el texto no se pinta con otra fuente
// mientras tanto.
const FONT_PRELOADS = [
  '/assets/fonts/bellerose/Bellerose.woff2', // nombre del header
  '/assets/fonts/alef/alef-400-latin.woff2', // menú
  '/assets/fonts/alef/alef-700-latin.woff2', // menú, elemento activo
  '/assets/fonts/ultra_condensed_san/UltraCondensedSansSerif.woff2', // títulos
  '/assets/fonts/open-sans/open-sans-latin.woff2', // texto
];

/**
 * Cabecera fija (sección 4). `nav` controla qué variante se pinta:
 *  - home: true            → solo "About | Contact", texto blanco sobre foto/vídeo.
 *  - activeItem            → 'foto' | 'produ' | 'about' | 'contact' | null
 *  - fotoSubmenu           → 'dropdown' (dentro de una categoría o proyecto:
 *                            aparece solo al pasar el ratón por "Foto") o
 *                            ausente/'none' (en /foto/ no hay desplegable,
 *                            ya se elige categoría con las tiles).
 *  - activeCategoria       → slug activo cuando fotoSubmenu === 'dropdown'.
 */
function renderCategoriasSubmenu(categorias, activeCategoria) {
  const items = categorias
    .map(
      (c) => `<a class="submenu__link${c.slug === activeCategoria ? ' is-active' : ''}"
        href="/foto/${c.slug}/"${c.slug === activeCategoria ? ' aria-current="page"' : ''}>${escapeHtml(c.titulo)}</a>`
    )
    .join('<span class="submenu__sep" aria-hidden="true">|</span>');

  return `<nav class="submenu submenu--dropdown" aria-label="Categorías de fotografía">${items}</nav>`;
}

function renderWordmark(site) {
  return `<a class="wordmark" href="/">${escapeHtml(site.wordmark)}</a>`;
}

function renderHeader({ site, nav, categorias }) {
  const isHome = Boolean(nav.home);
  const headerClass = classNames('site-header', isHome && 'site-header--on-media');

  if (isHome) {
    return `
      <header class="${headerClass}">
        <div class="site-header__row">
          ${renderWordmark(site)}
          <nav class="nav" aria-label="Principal">
            <a class="nav__link" href="/about/">${escapeHtml(site.nav.about)}</a>
            <span class="nav__sep" aria-hidden="true">|</span>
            <a class="nav__link" href="/contact/">${escapeHtml(site.nav.contact)}</a>
          </nav>
        </div>
      </header>`;
  }

  const isFoto = nav.activeItem === 'foto';
  // El desplegable de categorías (5.4) está en todas las páginas interiores
  // (foto, produ, about, contact), oculto hasta hover/focus sobre "Foto".
  const showDropdown = categorias.length > 0;
  const fotoLink = `<span class="nav__group">
        <a class="nav__link${isFoto ? ' is-active' : ''}" href="/foto/"${isFoto ? ' aria-current="page"' : ''}>${escapeHtml(site.nav.foto)}</a>
        ${showDropdown ? renderCategoriasSubmenu(categorias, isFoto ? nav.activeCategoria : null) : ''}
      </span>`;

  const navRow = `
    <nav class="nav" aria-label="Principal">
      ${fotoLink}
      <span class="nav__sep" aria-hidden="true">|</span>
      <a class="nav__link${nav.activeItem === 'produ' ? ' is-active' : ''}" href="/produ/"${nav.activeItem === 'produ' ? ' aria-current="page"' : ''}>${escapeHtml(site.nav.produ)}</a>
      <span class="nav__sep" aria-hidden="true">|</span>
      <a class="nav__link${nav.activeItem === 'about' ? ' is-active' : ''}" href="/about/"${nav.activeItem === 'about' ? ' aria-current="page"' : ''}>${escapeHtml(site.nav.about)}</a>
      <span class="nav__sep" aria-hidden="true">|</span>
      <a class="nav__link${nav.activeItem === 'contact' ? ' is-active' : ''}" href="/contact/"${nav.activeItem === 'contact' ? ' aria-current="page"' : ''}>${escapeHtml(site.nav.contact)}</a>
    </nav>`;

  return `
    <header class="${headerClass}">
      <div class="site-header__row">
        ${renderWordmark(site)}
        ${navRow}
      </div>
    </header>`;
}

export function layout({ site, title, description, nav, categorias, pageClass, bodyHtml, extraHead = '' }) {
  const mainClass = classNames('page', !nav.home && 'page--interior');

  return `<!DOCTYPE html>
<html lang="${escapeHtml(site.meta.lang)}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description || site.meta.description)}">
${FONT_PRELOADS.map((f) => `<link rel="preload" href="${f}" as="font" type="font/woff2" crossorigin>`).join('\n')}
<link rel="stylesheet" href="/css/tokens.css">
<link rel="stylesheet" href="/css/fonts.css">
<link rel="stylesheet" href="/css/base.css">
<link rel="stylesheet" href="/css/pages.css">
${extraHead}
</head>
<body class="${escapeHtml(pageClass || '')}">
<a class="skip-link" href="#main">Saltar al contenido</a>
${renderHeader({ site, nav, categorias })}
<main id="main" class="${mainClass}">
${bodyHtml}
</main>
</body>
</html>
`;
}
