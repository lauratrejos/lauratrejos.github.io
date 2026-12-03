// Home (sección 5.1): cada panel (Fotografía y Producción) pasa sus
// portadas al poner el ratón encima. Sin dependencias.
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const SLIDE_INTERVAL = 3800; // antes 1200ms — mucho más lento, como pidió el cliente

function initSlideshow(root) {
  const slides = Array.from(root.querySelectorAll('.home-slide'));
  if (slides.length < 2 || reduceMotion) return;

  const panel = root.closest('.home-split__panel');
  let index = 0;
  let zTop = 1;
  let timer = null;

  // Cross-fade sin flash: la foto entrante sube de z-index y funde su
  // opacidad 0→1 SOBRE la saliente (que se queda opaca debajo). Solo se le
  // quita is-active a la saliente cuando la entrante ya está totalmente
  // cubriéndola (transitionend) — así nunca hay un instante en que ambas
  // sean semitransparentes a la vez y se vea el fondo de la página.
  function show(next) {
    const prev = slides[index];
    const nextSlide = slides[next];
    zTop += 1;
    nextSlide.style.zIndex = String(zTop);
    nextSlide.classList.add('is-active');
    const onDone = (e) => {
      if (e.target !== nextSlide || e.propertyName !== 'opacity') return;
      nextSlide.removeEventListener('transitionend', onDone);
      if (prev !== nextSlide) prev.classList.remove('is-active');
    };
    nextSlide.addEventListener('transitionend', onDone);
    index = next;
  }

  function start() {
    if (timer) return;
    timer = setInterval(() => show((index + 1) % slides.length), SLIDE_INTERVAL);
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    // Reset instantáneo (sin fundido) al primer slide: el panel deja de
    // verse en cuanto el ratón sale, no hace falta transición.
    slides.forEach((s, i) => {
      s.style.transition = 'none';
      s.classList.toggle('is-active', i === 0);
      s.style.zIndex = i === 0 ? String(++zTop) : '';
    });
    // Fuerza reflow antes de restaurar la transición para el próximo hover.
    void root.offsetHeight;
    slides.forEach((s) => { s.style.transition = ''; });
    index = 0;
  }

  panel.addEventListener('mouseenter', start);
  panel.addEventListener('mouseleave', stop);
  panel.addEventListener('focusin', start);
  panel.addEventListener('focusout', (e) => {
    if (!panel.contains(e.relatedTarget)) stop();
  });
}

document.querySelectorAll('.home-slideshow').forEach(initSlideshow);
