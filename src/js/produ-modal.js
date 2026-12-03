// Modal de producción: vídeo casi a todo el alto sobre fondo oscuro, con
// título y tipo abajo a la derecha. El vídeo puede ser YouTube, Vimeo, una
// URL directa a un fichero o un vídeo propio copiado en dist/ (ver
// scripts/lib/projects.js → parseVideo). Deep link vía /produ/<slug>/.
const modal = document.getElementById('produModal');
if (modal) {
  const player = document.getElementById('produPlayer');
  const titleEl = document.getElementById('produModalTitle');
  const tipoEl = document.getElementById('produModalTipo');
  const triggers = Array.from(document.querySelectorAll('[data-produ-trigger]'));
  const closeEls = Array.from(modal.querySelectorAll('[data-produ-close]'));

  let originEl = null;

  const escapeAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

  function playerHtml(kind, src, title) {
    const t = escapeAttr(title);
    const iframe = (url) =>
      `<iframe src="${escapeAttr(url)}" title="${t}" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
    switch (kind) {
      case 'youtube':
        return iframe(`https://www.youtube-nocookie.com/embed/${src}?autoplay=1&rel=0`);
      case 'vimeo':
        return iframe(`https://player.vimeo.com/video/${src}?autoplay=1&dnt=1`);
      case 'file':
      case 'url':
        return `<video src="${escapeAttr(src)}" title="${t}" controls autoplay playsinline></video>`;
      default:
        return `<p>Vídeo pendiente.</p>`;
    }
  }

  function onKeydown(e) {
    if (e.key === 'Escape') close();
  }

  function open(trigger) {
    originEl = trigger;
    const { videoKind, videoSrc, title, tipo, slug } = trigger.dataset;
    titleEl.textContent = title || '';
    tipoEl.textContent = tipo || '';
    tipoEl.hidden = !tipo;
    player.innerHTML = playerHtml(videoKind, videoSrc, title || '');
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeydown);
    modal.querySelector('.produ-modal__close').focus();
    history.replaceState(null, '', `/produ/${slug}/`);
  }

  function close() {
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    player.innerHTML = ''; // corta la reproducción
    document.removeEventListener('keydown', onKeydown);
    if (location.pathname !== '/produ/') history.replaceState(null, '', '/produ/');
    if (originEl) originEl.focus();
  }

  triggers.forEach((t) => t.addEventListener('click', () => open(t)));
  closeEls.forEach((el) => el.addEventListener('click', close));

  if (window.__autoOpenProdu) {
    const trigger = triggers.find((t) => t.dataset.slug === window.__autoOpenProdu);
    if (trigger) open(trigger);
  }
}
