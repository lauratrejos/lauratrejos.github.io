// Visor de proyecto (sección 5.5): abrir/cerrar, flechas con wrap-around,
// zoom+pan+rueda, teclado, foco atrapado, estado en la URL (#foto-N).
const gallery = window.__gallery || [];
if (gallery.length) {
  const items = Array.from(document.querySelectorAll('#collage .collage-item'));
  const lightbox = document.getElementById('lightbox');
  const stage = document.getElementById('lightboxStage');
  const closeBtn = lightbox.querySelector('[data-lightbox-close]');
  const prevBtn = lightbox.querySelector('[data-lightbox-prev]');
  const nextBtn = lightbox.querySelector('[data-lightbox-next]');
  const zoomRange = document.getElementById('lightboxZoom');
  const zoomBar = lightbox.querySelector('.lightbox__zoombar');

  const ZOOM_MIN = 1;
  const ZOOM_MAX = 4;

  let currentIndex = 0;
  let originEl = null;
  // Dos estados del visor: normal (foto mediana, sin barra, cursor lupa) y
  // ampliado (foto a todo el alto disponible + barra de zoom + paneo).
  let expanded = false;
  let zoomed = false;
  let scale = 1;
  let panX = 0;
  let panY = 0;
  let panCleanup = null;
  let dragMoved = false; // evita que el 'click' nativo que sigue a un
  // arrastre de paneo (mousedown→mousemove→mouseup en el mismo elemento
  // SIEMPRE dispara 'click', se mueva o no) cierre el zoom justo al soltar.

  const escapeAttr = (s) => String(s).replace(/"/g, '&quot;');

  function preload(i) {
    const idx = ((i % gallery.length) + gallery.length) % gallery.length;
    const img = new Image();
    img.src = gallery[idx].full;
  }

  function render(index) {
    currentIndex = index;
    const item = gallery[index];
    stage.innerHTML = `
      <picture>
        <source type="image/avif" srcset="${item.avif}">
        <source type="image/webp" srcset="${item.webp}">
        <img src="${item.full}" width="${item.w}" height="${item.h}" alt="${escapeAttr(item.alt)}" draggable="false">
      </picture>`;
    resetZoom();
    history.replaceState(null, '', `#foto-${index + 1}`);
    preload(index + 1);
    preload(index - 1);
  }

  function step(delta) {
    render((currentIndex + delta + gallery.length) % gallery.length);
  }

  function getFocusable() {
    return Array.from(lightbox.querySelectorAll('button, input[type="range"]')).filter((el) => !el.closest('[hidden]'));
  }

  // Animación FLIP sobre el stage (su transform no lo usa nadie más; el de
  // la <img> es del zoom): se mide antes y después del cambio de tamaño y
  // se anima desde la posición/tamaño viejos, para que la foto crezca o
  // encoja suave en vez de saltar.
  function setExpanded(next, { animate = true } = {}) {
    const before = animate && !lightbox.hidden ? stage.getBoundingClientRect() : null;
    expanded = next;
    lightbox.classList.toggle('is-expanded', expanded);
    if (zoomBar) zoomBar.hidden = !expanded;
    resetZoom();
    if (!before || !before.width || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const after = stage.getBoundingClientRect();
    if (!after.width) return;
    const dx = before.left + before.width / 2 - (after.left + after.width / 2);
    const dy = before.top + before.height / 2 - (after.top + after.height / 2);
    const s = before.width / after.width;
    stage.style.transition = 'none';
    stage.style.transform = `translate(${dx}px, ${dy}px) scale(${s})`;
    stage.getBoundingClientRect(); // fuerza el reflow antes de animar
    stage.style.transition = 'transform var(--dur) var(--ease)';
    stage.style.transform = '';
    stage.addEventListener('transitionend', () => { stage.style.transition = ''; }, { once: true });
  }

  function onKeydown(e) {
    if (lightbox.hidden) return;
    if (e.key === 'Escape') return expanded ? setExpanded(false) : close();
    // Las flechas SIEMPRE pasan de foto, nunca mueven la barra de zoom
    // (que bloquea su propia respuesta nativa a flechas, ver más abajo).
    if (e.key === 'ArrowLeft') return step(-1);
    if (e.key === 'ArrowRight') return step(1);
    if (e.key === 'Tab') {
      const focusable = getFocusable();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  function open(index, origin) {
    originEl = origin;
    setExpanded(false, { animate: false });
    render(index);
    lightbox.hidden = false;
    lightbox.setAttribute('aria-hidden', 'false');
    document.body.classList.add('lightbox-open'); // oculta .project-title: su
    // truco de mix-blend-mode se rompe bajo el velo del visor (se ve negro plano)
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeydown);
    closeBtn.focus();
  }

  function close() {
    lightbox.hidden = true;
    lightbox.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('lightbox-open');
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onKeydown);
    if (location.hash.startsWith('#foto-')) history.replaceState(null, '', location.pathname + location.search);
    if (originEl) originEl.focus();
  }

  function resetZoom() {
    zoomed = false;
    scale = 1;
    panX = 0;
    panY = 0;
    dragMoved = false;
    stage.classList.remove('is-zoomed');
    const img = stage.querySelector('img');
    if (img) img.style.transform = '';
    if (panCleanup) {
      panCleanup();
      panCleanup = null;
    }
    if (zoomRange) zoomRange.value = '1';
  }

  function applyTransform() {
    const img = stage.querySelector('img');
    if (img) img.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
  }

  // Único punto de entrada para cambiar el zoom (click, rueda o la barra):
  // mantiene scale, la clase is-zoomed, el paneo y el valor de la barra
  // siempre sincronizados entre sí.
  function setScale(next, { fromRange = false } = {}) {
    scale = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
    zoomed = scale > ZOOM_MIN;
    stage.classList.toggle('is-zoomed', zoomed);
    if (zoomed && !panCleanup) enablePan();
    if (!zoomed) {
      panX = 0;
      panY = 0;
      if (panCleanup) {
        panCleanup();
        panCleanup = null;
      }
    }
    applyTransform();
    if (!fromRange && zoomRange) zoomRange.value = String(scale);
  }

  function enablePan() {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    const onDown = (e) => {
      dragging = true;
      startX = e.clientX - panX;
      startY = e.clientY - panY;
    };
    const onMove = (e) => {
      if (!dragging) return;
      // Sin transición SOLO mientras se arrastra de verdad: el nivel de
      // zoom (click/rueda/barra) sí anima suave, el paneo sigue al ratón
      // sin retraso.
      stage.classList.add('is-panning');
      const nextX = e.clientX - startX;
      const nextY = e.clientY - startY;
      if (Math.abs(nextX - panX) > 3 || Math.abs(nextY - panY) > 3) dragMoved = true;
      panX = nextX;
      panY = nextY;
      applyTransform();
    };
    const onUp = () => {
      dragging = false;
      stage.classList.remove('is-panning');
    };
    stage.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    panCleanup = () => {
      stage.removeEventListener('mousedown', onDown);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }

  items.forEach((el) => {
    el.addEventListener('click', () => open(Number(el.dataset.index), el));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open(Number(el.dataset.index), el);
      }
    });
  });

  closeBtn.addEventListener('click', close);
  prevBtn.addEventListener('click', () => step(-1));
  nextBtn.addEventListener('click', () => step(1));

  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) close();
  });

  stage.addEventListener('click', (e) => {
    e.stopPropagation();
    if (dragMoved) {
      dragMoved = false; // era un arrastre de paneo, no un click real
      return;
    }
    // Normal → ampliado. Ya ampliado y sin zoom, el click vuelve al tamaño
    // normal; con zoom aplicado el click no hace nada (se está paneando).
    if (!expanded) setExpanded(true);
    else if (!zoomed) setExpanded(false);
  });

  stage.addEventListener(
    'wheel',
    (e) => {
      if (!expanded) return;
      e.preventDefault();
      // Paso proporcional al scroll real (no un salto fijo grande) y
      // acotado por evento: con un trackpad que dispara muchos eventos
      // "wheel" seguidos, un paso fijo de 0.2 se sentía descontrolado,
      // como si saltara directo al máximo.
      const step = Math.max(-0.12, Math.min(0.12, -e.deltaY * 0.0025));
      setScale(scale + step);
    },
    { passive: false }
  );

  if (zoomRange) {
    zoomRange.addEventListener('input', () => {
      setScale(parseFloat(zoomRange.value), { fromRange: true });
    });
    // Evita que arrastrar la barra cierre el visor o dispare el paneo del stage.
    zoomRange.addEventListener('click', (e) => e.stopPropagation());
    zoomRange.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      stage.classList.add('is-panning'); // sin transición mientras se arrastra la barra
    });
    window.addEventListener('mouseup', () => stage.classList.remove('is-panning'));
    // Bloquea la respuesta nativa del <input type="range"> a las flechas
    // (subiría/bajaría el zoom): el evento sigue subiendo hasta document,
    // donde onKeydown lo usa para pasar de foto en su lugar.
    zoomRange.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
      }
    });
  }

  // Deep link: #foto-3 al cargar la página.
  const m = location.hash.match(/^#foto-(\d+)$/);
  if (m) {
    const idx = Number(m[1]) - 1;
    if (idx >= 0 && idx < gallery.length) open(idx, items[idx] || null);
  }

  window.addEventListener('popstate', () => {
    if (!location.hash.startsWith('#foto-') && !lightbox.hidden) close();
  });
}
