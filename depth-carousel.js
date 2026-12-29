// DepthCarousel — vanilla ES module port of the React Bits component
// (JS + CSS variant). A stack of image cards receding into depth: the front
// card is sharp, the ones behind fan out, tilt, darken and blur. Drag, scroll,
// arrow keys, the arrow buttons or the dots move through it. Same layout maths
// and GSAP easing as the original; gsap comes from esm.sh, no React.
//
//   import { mountDepthCarousel } from './depth-carousel.js';
//   mountDepthCarousel(element, { items: ['a.jpg', { image: 'b.jpg', alt: 'B' }], ... });
//
// Returns { goTo(index), destroy() }. Styles: depth-carousel.css.

import gsap from 'https://esm.sh/gsap@3.12.5';

const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
const normalizeItem = it => (typeof it === 'string' ? { image: it, alt: '' } : it);

const DEFAULTS = {
  items: [],
  cardWidth: 300,
  cardHeight: 380,
  radius: 18,
  tint: '#05060a',
  depth: 220,
  spread: 90,
  tilt: 22,
  tiltDirection: 'right',
  perspective: 1400,
  visibleCards: 4,
  falloff: 0.2,
  blur: 6,
  duration: 700,
  ease: 'power3.out',
  autoplay: false,
  autoplayDelay: 3200,
  loop: true,
  showControls: true,
  showIndicators: true,
  onChange: null,
  label: 'Depth carousel'
};

const arrowSvg = d =>
  `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function mountDepthCarousel(root, options = {}) {
  const cfg = { ...DEFAULTS, ...options };
  const data = (Array.isArray(cfg.items) ? cfg.items : []).map(normalizeItem);
  const count = data.length;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let pos = 0;
  let focus = 0;
  let tween = null;
  let scale = 1;
  let drag = null;
  let wheelTimer = null;
  let autoTimer = null;

  // ---- DOM ----
  root.classList.add('depth-carousel');
  root.style.setProperty('--dc-perspective', `${cfg.perspective}px`);
  root.setAttribute('role', 'group');
  root.setAttribute('aria-roledescription', 'carousel');
  root.setAttribute('aria-label', cfg.label);
  root.tabIndex = 0;

  const stage = document.createElement('div');
  stage.className = 'depth-carousel__stage';
  const cards = [];
  const overlays = [];
  data.forEach((item, i) => {
    const card = document.createElement('div');
    card.className = 'depth-carousel__card';
    card.style.width = `${cfg.cardWidth}px`;
    card.style.height = `${cfg.cardHeight}px`;
    card.style.borderRadius = `${cfg.radius}px`;
    card.setAttribute('aria-roledescription', 'slide');
    card.setAttribute('aria-label', `${i + 1} of ${count}`);
    const img = document.createElement('img');
    img.className = 'depth-carousel__img';
    img.src = item.image;
    img.alt = item.alt || '';
    img.draggable = false;
    const tintEl = document.createElement('span');
    tintEl.className = 'depth-carousel__tint';
    tintEl.style.background = cfg.tint;
    card.append(img, tintEl);
    card.addEventListener('click', () => {
      if (drag?.moved) return;
      setFocus(i, true);
    });
    stage.append(card);
    cards.push(card);
    overlays.push(tintEl);
  });
  root.replaceChildren(stage);

  let dots = [];
  if (cfg.showControls && count > 1) {
    const prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'depth-carousel__arrow depth-carousel__arrow--prev';
    prev.setAttribute('aria-label', 'Previous slide');
    prev.innerHTML = arrowSvg('M15 5l-7 7 7 7');
    prev.addEventListener('click', () => navigateBy(-1));
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'depth-carousel__arrow depth-carousel__arrow--next';
    next.setAttribute('aria-label', 'Next slide');
    next.innerHTML = arrowSvg('M9 5l7 7-7 7');
    next.addEventListener('click', () => navigateBy(1));
    root.append(prev, next);
  }
  if (cfg.showIndicators && count > 1) {
    const wrap = document.createElement('div');
    wrap.className = 'depth-carousel__dots';
    wrap.setAttribute('role', 'tablist');
    wrap.setAttribute('aria-label', 'Slides');
    dots = data.map((_, i) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.setAttribute('role', 'tab');
      dot.setAttribute('aria-label', `Go to slide ${i + 1}`);
      dot.className = 'depth-carousel__dot';
      dot.addEventListener('click', () => setFocus(i, true));
      wrap.append(dot);
      return dot;
    });
    root.append(wrap);
  }

  function markActive(active) {
    cards.forEach((card, i) => card.setAttribute('aria-hidden', String(active !== i)));
    dots.forEach((dot, i) => {
      dot.classList.toggle('is-active', active === i);
      dot.setAttribute('aria-selected', String(active === i));
    });
  }

  function layout(p) {
    const n = count;
    if (!n) return;
    const dir = cfg.tiltDirection === 'left' ? -1 : 1;
    for (let i = 0; i < n; i++) {
      const el = cards[i];
      let d = i - p;
      if (cfg.loop && n > 1) {
        d = ((d % n) + n) % n;
        if (d > n / 2) d -= n;
      }
      const back = Math.max(0, d);
      const az = Math.abs(d);
      const shown = az <= cfg.visibleCards + 0.5;
      const tz = -cfg.depth * d;
      const tx = dir * cfg.spread * d;
      const ry = dir * cfg.tilt * clamp(d, 0, 1);
      let opacity = d < 0 ? Math.max(0, 1 + d) : 1;
      if (!shown) opacity = 0;
      const brightness = Math.max(0.15, 1 - back * cfg.falloff);
      const blurPx = cfg.blur > 0 ? Math.min(cfg.blur, (back / Math.max(1, cfg.visibleCards)) * cfg.blur) : 0;
      const zi = Math.round(2000 - d * 20);
      el.style.transform = `translate(-50%, -50%) scale(${scale}) translateX(${tx.toFixed(2)}px) translateZ(${tz.toFixed(2)}px) rotateY(${ry.toFixed(3)}deg)`;
      el.style.opacity = opacity.toFixed(3);
      el.style.filter = `brightness(${brightness.toFixed(3)}) blur(${blurPx.toFixed(2)}px)`;
      el.style.zIndex = String(zi);
      el.style.pointerEvents = shown && opacity > 0.05 ? 'auto' : 'none';
      overlays[i].style.opacity = clamp(back * cfg.falloff * 1.25, 0, 0.86).toFixed(3);
    }
  }

  function tweenTo(target, animate) {
    tween?.kill();
    const proxy = { p: pos };
    const dur = animate && !reduced ? cfg.duration / 1000 : 0;
    tween = gsap.to(proxy, {
      p: target,
      duration: dur,
      ease: cfg.ease,
      onUpdate: () => {
        pos = proxy.p;
        layout(pos);
      },
      onComplete: () => {
        if (count > 0) pos = ((pos % count) + count) % count;
        layout(pos);
      }
    });
  }

  function setFocus(rawIndex, animate = true) {
    const n = count;
    if (!n) return;
    const idx = cfg.loop ? ((rawIndex % n) + n) % n : clamp(rawIndex, 0, n - 1);
    let delta = idx - pos;
    if (cfg.loop && n > 1) {
      delta = ((delta % n) + n) % n;
      if (delta > n / 2) delta -= n;
    }
    tweenTo(pos + delta, animate);
    if (idx !== focus) {
      focus = idx;
      markActive(idx);
      cfg.onChange?.(idx, data[idx]);
    }
  }

  const navigateBy = step => setFocus(focus + step, true);

  // ---- sizing ----
  const resizeObserver = new ResizeObserver(entries => {
    const w = entries[0].contentRect.width;
    const needed = cfg.cardWidth + Math.abs(cfg.spread) * 2 + 120;
    scale = clamp(w / needed, 0.4, 1);
    layout(pos);
  });
  resizeObserver.observe(root);

  // ---- wheel ----
  const onWheel = e => {
    if (count < 2) return;
    e.preventDefault();
    tween?.kill();
    const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const delta = e.deltaMode === 1 ? raw * 24 : raw;
    pos += clamp(delta / (cfg.cardWidth * 0.9), -0.6, 0.6);
    layout(pos);
    if (wheelTimer) clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => setFocus(Math.round(pos), true), 130);
  };
  root.addEventListener('wheel', onWheel, { passive: false });

  // ---- drag ----
  const onPointerDown = e => {
    if (count < 2 || e.target.closest('.depth-carousel__arrow, .depth-carousel__dots')) return;
    tween?.kill();
    drag = { x: e.clientX, startPos: pos, lastX: e.clientX, lastT: performance.now(), v: 0, moved: false, id: e.pointerId };
  };
  const onPointerMove = e => {
    if (!drag) return;
    const stepPx = Math.max(cfg.cardWidth * 0.55 * scale, 40);
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 4) {
      drag.moved = true;
      try {
        root.setPointerCapture(drag.id);
      } catch {
        /* optional */
      }
    }
    if (!drag.moved) return;
    const now = performance.now();
    const dt = Math.max(now - drag.lastT, 1);
    drag.v = (e.clientX - drag.lastX) / dt;
    drag.lastX = e.clientX;
    drag.lastT = now;
    pos = drag.startPos - dx / stepPx;
    layout(pos);
  };
  const onPointerEnd = () => {
    const d = drag;
    if (!d) return;
    // keep `moved` visible to the click that follows a drag, then clear it
    setTimeout(() => {
      if (drag === d) drag = null;
    }, 0);
    if (!d.moved) {
      drag = null;
      return;
    }
    const stepPx = Math.max(cfg.cardWidth * 0.55 * scale, 40);
    setFocus(Math.round(pos - (d.v * 180) / stepPx), true);
  };
  root.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('pointermove', onPointerMove);
  root.addEventListener('pointerup', onPointerEnd);
  root.addEventListener('pointercancel', onPointerEnd);

  // ---- keys ----
  const onKeyDown = e => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      navigateBy(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      navigateBy(1);
    }
  };
  root.addEventListener('keydown', onKeyDown);

  // ---- autoplay (pauses on hover / focus) ----
  let hovered = false;
  let focused = false;
  const onEnter = () => (hovered = true);
  const onLeave = () => (hovered = false);
  const onFocusIn = () => (focused = true);
  const onFocusOut = () => (focused = false);
  if (cfg.autoplay && !reduced && count > 1) {
    root.addEventListener('mouseenter', onEnter);
    root.addEventListener('mouseleave', onLeave);
    root.addEventListener('focusin', onFocusIn);
    root.addEventListener('focusout', onFocusOut);
    autoTimer = setInterval(() => {
      if (!hovered && !focused) navigateBy(1);
    }, Math.max(cfg.autoplayDelay, 600));
  }

  markActive(0);
  layout(0);

  return {
    goTo: index => setFocus(index, true),
    destroy() {
      tween?.kill();
      if (wheelTimer) clearTimeout(wheelTimer);
      if (autoTimer) clearInterval(autoTimer);
      resizeObserver.disconnect();
      root.removeEventListener('wheel', onWheel);
      root.removeEventListener('pointerdown', onPointerDown);
      root.removeEventListener('pointermove', onPointerMove);
      root.removeEventListener('pointerup', onPointerEnd);
      root.removeEventListener('pointercancel', onPointerEnd);
      root.removeEventListener('keydown', onKeyDown);
      root.removeEventListener('mouseenter', onEnter);
      root.removeEventListener('mouseleave', onLeave);
      root.removeEventListener('focusin', onFocusIn);
      root.removeEventListener('focusout', onFocusOut);
      root.replaceChildren();
    }
  };
}
