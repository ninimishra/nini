// ---- Cultr: DomeGallery ----
// Vanilla-JS port of the React Bits <DomeGallery /> (JS + CSS variant).
// A sphere of picture tiles you drag to spin (with inertia); click a tile to
// enlarge it, click outside or press Escape to put it back. Pointer events
// replace @use-gesture. No React.
//
//   import { mountDomeGallery } from './dome-gallery.js';
//   const dome = mountDomeGallery(el, { images: [], fit: 0.65, ... });
//   dome.setImages(['a.jpg', { src: 'b.jpg', alt: '' }]);
//   dome.destroy();
// Empty images → empty tiles (nothing opens when clicked).

const DEFAULTS = { maxVerticalRotationDeg: 5, dragSensitivity: 20, enlargeTransitionMs: 300, segments: 35 };
const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
const normalizeAngle = d => ((d % 360) + 360) % 360;
const wrapAngleSigned = deg => ((((deg + 180) % 360) + 360) % 360) - 180;
const getDataNumber = (el, name, fallback) => {
  const n = parseFloat(el.dataset[name]);
  return Number.isFinite(n) ? n : fallback;
};

function buildItems(pool, seg) {
  const xCols = Array.from({ length: seg }, (_, i) => -37 + i * 2);
  const evenYs = [-4, -2, 0, 2, 4];
  const oddYs = [-3, -1, 1, 3, 5];
  const coords = xCols.flatMap((x, c) => (c % 2 === 0 ? evenYs : oddYs).map(y => ({ x, y, sizeX: 2, sizeY: 2 })));
  if (!pool.length) return coords.map(c => ({ ...c, src: '', alt: '' }));
  const normalized = pool.map(img => (typeof img === 'string' ? { src: img, alt: '' } : { src: img.src || '', alt: img.alt || '' }));
  const used = Array.from({ length: coords.length }, (_, i) => normalized[i % normalized.length]);
  for (let i = 1; i < used.length; i++) {
    if (used[i].src === used[i - 1].src) {
      for (let j = i + 1; j < used.length; j++) {
        if (used[j].src !== used[i].src) { [used[i], used[j]] = [used[j], used[i]]; break; }
      }
    }
  }
  return coords.map((c, i) => ({ ...c, src: used[i].src, alt: used[i].alt }));
}

function computeItemBaseRotation(offsetX, offsetY, sizeX, sizeY, segments) {
  const unit = 360 / segments / 2;
  return { rotateX: unit * (offsetY - (sizeY - 1) / 2), rotateY: unit * (offsetX + (sizeX - 1) / 2) };
}

const div = cls => { const d = document.createElement('div'); if (cls) d.className = cls; return d; };

export function mountDomeGallery(container, opts = {}) {
  const o = {
    images: [], fit: 0.5, fitBasis: 'auto', minRadius: 600, maxRadius: Infinity, padFactor: 0.25,
    overlayBlurColor: '#120F17', maxVerticalRotationDeg: DEFAULTS.maxVerticalRotationDeg,
    dragSensitivity: DEFAULTS.dragSensitivity, enlargeTransitionMs: DEFAULTS.enlargeTransitionMs,
    segments: DEFAULTS.segments, dragDampening: 2, openedImageWidth: '400px', openedImageHeight: '400px',
    imageBorderRadius: '30px', openedImageBorderRadius: '30px', grayscale: true, ...opts
  };

  // ---- DOM ----
  const root = div('sphere-root');
  root.style.setProperty('--segments-x', o.segments);
  root.style.setProperty('--segments-y', o.segments);
  root.style.setProperty('--overlay-blur-color', o.overlayBlurColor);
  root.style.setProperty('--tile-radius', o.imageBorderRadius);
  root.style.setProperty('--enlarge-radius', o.openedImageBorderRadius);
  root.style.setProperty('--image-filter', o.grayscale ? 'grayscale(1)' : 'none');
  const main = document.createElement('main');
  main.className = 'sphere-main';
  const stage = div('stage');
  const sphere = div('sphere');
  stage.append(sphere);
  const viewer = div('viewer');
  const scrim = div('scrim');
  const frame = div('frame');
  viewer.append(scrim, frame);
  main.append(stage, div('overlay'), div('overlay overlay--blur'), div('edge-fade edge-fade--top'), div('edge-fade edge-fade--bottom'), viewer);
  root.append(main);
  container.append(root);

  let rotation = { x: 0, y: 0 };
  let startRot = { x: 0, y: 0 };
  let startPos = null;
  let dragging = false;
  let moved = false;
  let inertiaRAF = 0;
  let opening = false;
  let openStartedAt = 0;
  let lastDragEndAt = 0;
  let focusedEl = null;
  let originalTilePosition = null;
  let scrollLocked = false;
  let samples = [];

  const lockScroll = () => { if (scrollLocked) return; scrollLocked = true; document.body.classList.add('dg-scroll-lock'); };
  const unlockScroll = () => {
    if (!scrollLocked || root.getAttribute('data-enlarging') === 'true') return;
    scrollLocked = false;
    document.body.classList.remove('dg-scroll-lock');
  };
  const applyTransform = (x, y) => {
    sphere.style.transform = `translateZ(calc(var(--radius) * -1)) rotateX(${x}deg) rotateY(${y}deg)`;
  };

  // ---- tiles ----
  function renderItems(images) {
    sphere.replaceChildren();
    buildItems(images, o.segments).forEach(it => {
      const item = div('item');
      item.dataset.src = it.src;
      item.dataset.offsetX = it.x;
      item.dataset.offsetY = it.y;
      item.dataset.sizeX = it.sizeX;
      item.dataset.sizeY = it.sizeY;
      item.style.setProperty('--offset-x', it.x);
      item.style.setProperty('--offset-y', it.y);
      item.style.setProperty('--item-size-x', it.sizeX);
      item.style.setProperty('--item-size-y', it.sizeY);
      const tile = div('item__image');
      if (it.src) {
        tile.setAttribute('role', 'button');
        tile.tabIndex = 0;
        tile.setAttribute('aria-label', it.alt || 'Open image');
        const img = document.createElement('img');
        img.src = it.src;
        img.alt = it.alt;
        img.draggable = false;
        tile.append(img);
        tile.addEventListener('click', onTileClick);
        tile.addEventListener('pointerup', onTilePointerUp);
      } else {
        tile.classList.add('is-empty');
      }
      item.append(tile);
      sphere.append(item);
    });
  }

  // ---- size ----
  const ro = new ResizeObserver(entries => {
    const cr = entries[0].contentRect;
    const w = Math.max(1, cr.width), h = Math.max(1, cr.height);
    const minDim = Math.min(w, h), maxDim = Math.max(w, h), aspect = w / h;
    const basis = { min: minDim, max: maxDim, width: w, height: h }[o.fitBasis] ?? (aspect >= 1.3 ? w : minDim);
    let radius = Math.min(basis * o.fit, h * 1.35);
    radius = Math.round(clamp(radius, o.minRadius, o.maxRadius));
    root.style.setProperty('--radius', `${radius}px`);
    root.style.setProperty('--viewer-pad', `${Math.max(8, Math.round(minDim * o.padFactor))}px`);
    applyTransform(rotation.x, rotation.y);
  });
  ro.observe(root);
  applyTransform(0, 0);

  // ---- inertia ----
  const stopInertia = () => { if (inertiaRAF) { cancelAnimationFrame(inertiaRAF); inertiaRAF = 0; } };
  function startInertia(vx, vy) {
    const MAX_V = 1.4;
    let vX = clamp(vx, -MAX_V, MAX_V) * 80;
    let vY = clamp(vy, -MAX_V, MAX_V) * 80;
    let frames = 0;
    const d = clamp(o.dragDampening ?? 0.6, 0, 1);
    const frictionMul = 0.94 + 0.055 * d;
    const stopThreshold = 0.015 - 0.01 * d;
    const maxFrames = Math.round(90 + 270 * d);
    const step = () => {
      vX *= frictionMul;
      vY *= frictionMul;
      if ((Math.abs(vX) < stopThreshold && Math.abs(vY) < stopThreshold) || ++frames > maxFrames) { inertiaRAF = 0; return; }
      const nextX = clamp(rotation.x - vY / 200, -o.maxVerticalRotationDeg, o.maxVerticalRotationDeg);
      const nextY = wrapAngleSigned(rotation.y + vX / 200);
      rotation = { x: nextX, y: nextY };
      applyTransform(nextX, nextY);
      inertiaRAF = requestAnimationFrame(step);
    };
    stopInertia();
    inertiaRAF = requestAnimationFrame(step);
  }

  // ---- drag (replaces @use-gesture) ----
  function onPointerDown(e) {
    if (focusedEl || e.button > 0) return;
    stopInertia();
    dragging = true;
    moved = false;
    startRot = { ...rotation };
    startPos = { x: e.clientX, y: e.clientY };
    samples = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }
  function onPointerMove(e) {
    if (focusedEl || !dragging || !startPos) return;
    const dx = e.clientX - startPos.x;
    const dy = e.clientY - startPos.y;
    if (!moved && dx * dx + dy * dy > 16) moved = true;
    const nextX = clamp(startRot.x - dy / o.dragSensitivity, -o.maxVerticalRotationDeg, o.maxVerticalRotationDeg);
    const nextY = wrapAngleSigned(startRot.y + dx / o.dragSensitivity);
    if (rotation.x !== nextX || rotation.y !== nextY) { rotation = { x: nextX, y: nextY }; applyTransform(nextX, nextY); }
    const now = performance.now();
    samples.push({ x: e.clientX, y: e.clientY, t: now });
    while (samples.length > 2 && now - samples[0].t > 100) samples.shift();
  }
  function onPointerUp(e) {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    if (!dragging) return;
    dragging = false;
    const first = samples[0];
    const now = performance.now();
    const dt = Math.max(1, now - first.t);
    let vx = (e.clientX - first.x) / dt;   // px per ms, like use-gesture's velocity × direction
    let vy = (e.clientY - first.y) / dt;
    if (now - samples[samples.length - 1].t > 120) { vx = 0; vy = 0; }  // held still before letting go
    if (Math.abs(vx) > 0.005 || Math.abs(vy) > 0.005) startInertia(vx, vy);
    if (moved) lastDragEndAt = performance.now();
    setTimeout(() => { moved = false; }, 0);
  }
  main.addEventListener('pointerdown', onPointerDown);

  // ---- close enlarged ----
  function close() {
    if (performance.now() - openStartedAt < 250) return;
    const el = focusedEl;
    if (!el) return;
    const parent = el.parentElement;
    const overlay = viewer.querySelector('.enlarge');
    if (!overlay) return;
    const refDiv = parent.querySelector('.item__image--reference');
    const originalPos = originalTilePosition;
    if (!originalPos) {
      overlay.remove();
      refDiv?.remove();
      parent.style.setProperty('--rot-y-delta', '0deg');
      parent.style.setProperty('--rot-x-delta', '0deg');
      el.style.visibility = '';
      el.style.zIndex = 0;
      focusedEl = null;
      root.removeAttribute('data-enlarging');
      opening = false;
      unlockScroll();
      return;
    }
    const currentRect = overlay.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const animating = div('enlarge-closing');
    animating.style.cssText = `position:absolute;left:${currentRect.left - rootRect.left}px;top:${currentRect.top - rootRect.top}px;width:${currentRect.width}px;height:${currentRect.height}px;z-index:9999;border-radius:var(--enlarge-radius,32px);overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,.35);transition:all ${o.enlargeTransitionMs}ms ease-out;pointer-events:none;margin:0;transform:none;`;
    const originalImg = overlay.querySelector('img');
    if (originalImg) {
      const img = originalImg.cloneNode();
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;';
      animating.append(img);
    }
    overlay.remove();
    root.append(animating);
    void animating.getBoundingClientRect();
    requestAnimationFrame(() => {
      animating.style.left = `${originalPos.left - rootRect.left}px`;
      animating.style.top = `${originalPos.top - rootRect.top}px`;
      animating.style.width = `${originalPos.width}px`;
      animating.style.height = `${originalPos.height}px`;
      animating.style.opacity = '0';
    });
    animating.addEventListener('transitionend', () => {
      animating.remove();
      originalTilePosition = null;
      refDiv?.remove();
      parent.style.transition = 'none';
      el.style.transition = 'none';
      parent.style.setProperty('--rot-y-delta', '0deg');
      parent.style.setProperty('--rot-x-delta', '0deg');
      requestAnimationFrame(() => {
        el.style.visibility = '';
        el.style.opacity = '0';
        el.style.zIndex = 0;
        focusedEl = null;
        root.removeAttribute('data-enlarging');
        requestAnimationFrame(() => {
          parent.style.transition = '';
          el.style.transition = 'opacity 300ms ease-out';
          requestAnimationFrame(() => {
            el.style.opacity = '1';
            setTimeout(() => {
              el.style.transition = '';
              el.style.opacity = '';
              opening = false;
              if (!dragging && root.getAttribute('data-enlarging') !== 'true') {
                scrollLocked = false;
                document.body.classList.remove('dg-scroll-lock');
              }
            }, 300);
          });
        });
      });
    }, { once: true });
  }
  scrim.addEventListener('click', close);
  const onKey = e => { if (e.key === 'Escape') close(); };
  window.addEventListener('keydown', onKey);

  // ---- open enlarged ----
  function openItemFromElement(el) {
    if (opening) return;
    opening = true;
    openStartedAt = performance.now();
    lockScroll();
    const parent = el.parentElement;
    focusedEl = el;
    el.setAttribute('data-focused', 'true');
    const parentRot = computeItemBaseRotation(
      getDataNumber(parent, 'offsetX', 0), getDataNumber(parent, 'offsetY', 0),
      getDataNumber(parent, 'sizeX', 2), getDataNumber(parent, 'sizeY', 2), o.segments);
    let rotY = -(normalizeAngle(parentRot.rotateY) + normalizeAngle(rotation.y)) % 360;
    if (rotY < -180) rotY += 360;
    const rotX = -parentRot.rotateX - rotation.x;
    parent.style.setProperty('--rot-y-delta', `${rotY}deg`);
    parent.style.setProperty('--rot-x-delta', `${rotX}deg`);
    const refDiv = div('item__image item__image--reference');
    refDiv.style.opacity = '0';
    refDiv.style.transform = `rotateX(${-parentRot.rotateX}deg) rotateY(${-parentRot.rotateY}deg)`;
    parent.append(refDiv);
    void refDiv.offsetHeight;
    const tileR = refDiv.getBoundingClientRect();
    const mainR = main.getBoundingClientRect();
    const frameR = frame.getBoundingClientRect();
    if (tileR.width <= 0 || tileR.height <= 0) {
      opening = false;
      focusedEl = null;
      refDiv.remove();
      unlockScroll();
      return;
    }
    originalTilePosition = { left: tileR.left, top: tileR.top, width: tileR.width, height: tileR.height };
    el.style.visibility = 'hidden';
    el.style.zIndex = 0;
    const overlay = div('enlarge');
    Object.assign(overlay.style, {
      position: 'absolute', left: `${frameR.left - mainR.left}px`, top: `${frameR.top - mainR.top}px`,
      width: `${frameR.width}px`, height: `${frameR.height}px`, opacity: '0', zIndex: '30',
      willChange: 'transform, opacity', transformOrigin: 'top left',
      transition: `transform ${o.enlargeTransitionMs}ms ease, opacity ${o.enlargeTransitionMs}ms ease`
    });
    const img = document.createElement('img');
    img.src = parent.dataset.src || el.querySelector('img')?.src || '';
    overlay.append(img);
    viewer.append(overlay);
    const sx0 = tileR.width / frameR.width;
    const sy0 = tileR.height / frameR.height;
    overlay.style.transform = `translate(${tileR.left - frameR.left}px, ${tileR.top - frameR.top}px) scale(${isFinite(sx0) && sx0 > 0 ? sx0 : 1}, ${isFinite(sy0) && sy0 > 0 ? sy0 : 1})`;
    setTimeout(() => {
      if (!overlay.parentElement) return;
      overlay.style.opacity = '1';
      overlay.style.transform = 'translate(0px, 0px) scale(1, 1)';
      root.setAttribute('data-enlarging', 'true');
    }, 16);
    if (o.openedImageWidth || o.openedImageHeight) {
      const onFirstEnd = ev => {
        if (ev.propertyName !== 'transform') return;
        overlay.removeEventListener('transitionend', onFirstEnd);
        const prev = overlay.style.transition;
        overlay.style.transition = 'none';
        const tw = o.openedImageWidth || `${frameR.width}px`;
        const th = o.openedImageHeight || `${frameR.height}px`;
        overlay.style.width = tw;
        overlay.style.height = th;
        const newRect = overlay.getBoundingClientRect();
        overlay.style.width = `${frameR.width}px`;
        overlay.style.height = `${frameR.height}px`;
        void overlay.offsetWidth;
        overlay.style.transition = `left ${o.enlargeTransitionMs}ms ease, top ${o.enlargeTransitionMs}ms ease, width ${o.enlargeTransitionMs}ms ease, height ${o.enlargeTransitionMs}ms ease`;
        requestAnimationFrame(() => {
          overlay.style.left = `${frameR.left - mainR.left + (frameR.width - newRect.width) / 2}px`;
          overlay.style.top = `${frameR.top - mainR.top + (frameR.height - newRect.height) / 2}px`;
          overlay.style.width = tw;
          overlay.style.height = th;
        });
        overlay.addEventListener('transitionend', () => { overlay.style.transition = prev; }, { once: true });
      };
      overlay.addEventListener('transitionend', onFirstEnd);
    }
  }
  function onTileClick(e) {
    if (dragging || moved || performance.now() - lastDragEndAt < 80 || opening) return;
    openItemFromElement(e.currentTarget);
  }
  function onTilePointerUp(e) {
    if (e.pointerType !== 'touch') return;
    onTileClick(e);
  }

  renderItems(o.images);

  return {
    setImages(images) { if (!focusedEl) renderItems(images || []); },
    destroy() {
      stopInertia();
      ro.disconnect();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      document.body.classList.remove('dg-scroll-lock');
      root.remove();
    }
  };
}
