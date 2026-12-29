// DepthText — vanilla ES module port of the React Bits component
// (JS + CSS variant). Builds stacked text layers into an extruded 3D word
// that tilts toward the pointer, orbits gently and presses in on hover.
//
//   import { mountDepthText } from './depth-text.js';
//   mountDepthText(document.getElementById('brandWord'), { text: 'Cultr', ... });
//
// The element you pass becomes the wrapper (it keeps its own tag, so an
// <h1> stays an <h1>). Returns { destroy() }. Styles live in depth-text.css.

const MAX_LAYERS = 64;
const INTRO_MS = 1200;
const PUSH_STIFFNESS = 260;
const PUSH_DAMPING = 17;
const PRESS_EXTRA = 0.25;
const FLOAT_EASE = 0.7;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const getLayerColor = (faceColor, depthColor, index, total) => {
  const progress = total <= 1 ? 1 : index / total;
  const eased = progress * progress;
  const faceMix = Math.round((1 - eased) * 72 + 4);
  return `color-mix(in srgb, color-mix(in srgb, ${faceColor} ${faceMix}%, ${depthColor}) 92%, black)`;
};

const getFadeColor = (depthColor, index, total, outline) => {
  const reach = layer => Math.pow(clamp(1 - (layer - 0.5) / total, 0, 1), 1.6);
  const here = reach(index);
  const behind = index >= total ? 0 : reach(index + 1);
  const alpha = outline ? here : behind >= 1 ? 1 : 1 - (1 - here) / (1 - behind);
  return `color-mix(in srgb, ${depthColor} ${(clamp(alpha, 0, 1) * 100).toFixed(2)}%, transparent)`;
};

const getTransform = (rotateX, rotateY, lift = 0, roll = 0, sink = 0) =>
  [
    lift ? `translateY(${lift.toFixed(2)}px)` : '',
    roll ? `rotateZ(${roll.toFixed(3)}deg)` : '',
    `rotateX(${rotateX.toFixed(3)}deg) rotateY(${rotateY.toFixed(3)}deg)`,
    sink ? `translateZ(${(-sink).toFixed(2)}px)` : ''
  ]
    .filter(Boolean)
    .join(' ');

const DEFAULTS = {
  text: 'Elevate',
  layers: 34,
  depth: 2.4,
  faceColor: 'currentColor',
  depthColor: '#7c3aed',
  gradientDepth: false,
  tilt: 7.5,
  pointerTracking: true,
  smoothing: 0.14,
  perspective: 900,
  autoOrbit: true,
  orbitSpeed: 0.35,
  hoverPush: 0,
  float: false,
  fontSize: 'clamp(3rem, 12vw, 7rem)',
  fontWeight: 900,
  shadow: true,
  outline: false,
  intro: true
};

export function mountDepthText(root, options = {}) {
  // null / undefined props fall back to the defaults, like the React version
  const o = { ...DEFAULTS };
  Object.entries(options).forEach(([key, value]) => {
    if (value !== null && value !== undefined) o[key] = value;
  });

  const safeLayers = clamp(Math.round(Number(o.layers) || 1), 2, MAX_LAYERS);
  const safeDepth = clamp(Number(o.depth) || 0, 0, 12);
  const safeTilt = clamp(Number(o.tilt) || 0, 0, 12);
  const safeSmoothing = clamp(Number(o.smoothing) || 0.14, 0.02, 0.35);
  const safePerspective = clamp(Number(o.perspective) || 900, 300, 2000);
  const safeOrbitSpeed = clamp(Number(o.orbitSpeed) || 0, 0, 2);
  const safePush = clamp(Number(o.hoverPush) || 0, 0, 1);
  const extent = safeLayers * safeDepth;
  const baseRotation = { x: -safeTilt * 0.32, y: safeTilt * 0.42 };

  // ---- DOM ----
  root.classList.add('depth-text');
  if (o.outline) root.classList.add('depth-text--outline');
  root.style.setProperty('--depth-text-perspective', `${safePerspective}px`);
  root.style.setProperty('--depth-text-font-size', o.fontSize);
  root.style.setProperty('--depth-text-font-weight', String(o.fontWeight));
  root.style.setProperty('--depth-text-face-color', o.faceColor);
  root.style.setProperty(
    '--depth-text-shadow',
    o.shadow && !o.gradientDepth
      ? `0 0.18em 0.32em color-mix(in srgb, ${o.depthColor} 24%, rgba(0, 0, 0, 0.42))`
      : 'none'
  );
  root.style.setProperty('--depth-text-face-shadow', o.shadow ? '0 0.035em 0.07em rgba(0, 0, 0, 0.28)' : 'none');

  const stage = document.createElement('span');
  stage.className = 'depth-text__stage';
  stage.style.transform = getTransform(baseRotation.x, baseRotation.y);
  stage.style.setProperty('--depth-text-grow', o.intro ? '0' : '1');

  for (let layerIndex = 0; layerIndex < safeLayers; layerIndex++) {
    const index = safeLayers - layerIndex;
    const layer = document.createElement('span');
    layer.setAttribute('aria-hidden', 'true');
    layer.className = index === safeLayers ? 'depth-text__layer depth-text__layer--back' : 'depth-text__layer';
    layer.style.color = o.gradientDepth
      ? getFadeColor(o.depthColor, index, safeLayers, o.outline)
      : getLayerColor(o.faceColor, o.depthColor, index, safeLayers);
    layer.style.transform = `translateZ(calc(var(--depth-text-grow, 1) * ${(-index * safeDepth).toFixed(2)}px))`;
    layer.textContent = o.text;
    stage.append(layer);
  }
  const face = document.createElement('span');
  face.className = 'depth-text__face';
  face.textContent = o.text;
  stage.append(face);
  root.replaceChildren(stage);

  // ---- motion ----
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const canTrackPointer = o.pointerTracking && finePointer && !reducedMotion;
  const listensToHover = (safePush > 0 || o.float) && !reducedMotion;

  let introProgress = o.intro ? 0 : 1;
  let frameId = 0;
  let visible = true;
  let activePointer = false;
  let hovered = false;
  let pressed = false;
  let lastTime = 0;
  let size = root.offsetHeight;
  const startTime = performance.now();
  const motion = { push: 0, velocity: 0, float: 0 };
  const current = { ...baseRotation };
  const target = { ...baseRotation };

  const sinkAmount = () => clamp(motion.push, -0.25, 1);

  const applyTransform = (now = performance.now()) => {
    const time = (now - startTime) / 1000;
    const drift = motion.float;
    stage.style.transform = getTransform(
      current.x + (drift ? Math.cos(time * 1.19) * 2 * drift : 0),
      current.y + (drift ? Math.sin(time * 0.86 + 2.1) * 4 * drift : 0),
      drift ? Math.sin(time * 1.43) * size * 0.045 * drift : 0,
      drift ? Math.sin(time * 1.03 + 0.8) * 1.6 * drift : 0,
      sinkAmount() * extent
    );
  };

  const applyGrow = () => {
    const grow = introProgress >= 1 ? 1 : 1 - Math.pow(1 - introProgress, 3);
    const value = grow * (1 - sinkAmount());
    stage.style.setProperty('--depth-text-grow', value === 1 ? '1' : value.toFixed(4));
  };

  if (reducedMotion) {
    introProgress = 1;
    applyGrow();
    applyTransform();
    return { destroy() {} };
  }

  const stop = () => {
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
  };

  const tick = now => {
    const delta = lastTime ? Math.min(now - lastTime, 50) : 16;
    lastTime = now;

    if (introProgress < 1) introProgress = Math.min(1, introProgress + delta / INTRO_MS);

    if ((!canTrackPointer || !activePointer) && o.autoOrbit) {
      const elapsed = (now - startTime) / 1000;
      const orbit = elapsed * safeOrbitSpeed * Math.PI * 2;
      const fallbackAmount = canTrackPointer ? 0.18 : 0.55;
      target.x = baseRotation.x + Math.sin(orbit) * safeTilt * fallbackAmount;
      target.y = baseRotation.y + Math.cos(orbit * 0.85) * safeTilt * fallbackAmount;
    }

    current.x += (target.x - current.x) * safeSmoothing;
    current.y += (target.y - current.y) * safeSmoothing;

    const pushGoal = safePush > 0 && (hovered || pressed) ? Math.min(1, safePush + (pressed ? PRESS_EXTRA : 0)) : 0;
    let remaining = delta / 1000;
    while (remaining > 0) {
      const step = Math.min(remaining, 1 / 120);
      motion.velocity += (PUSH_STIFFNESS * (pushGoal - motion.push) - PUSH_DAMPING * motion.velocity) * step;
      motion.push += motion.velocity * step;
      remaining -= step;
    }
    const springIdle = Math.abs(pushGoal - motion.push) < 0.0005 && Math.abs(motion.velocity) < 0.002;
    if (springIdle) {
      motion.push = pushGoal;
      motion.velocity = 0;
    }

    const floatGoal = o.float && !hovered && !pressed ? 1 : 0;
    motion.float += (floatGoal - motion.float) * (1 - Math.exp(-delta / 1000 / FLOAT_EASE));
    if (Math.abs(floatGoal - motion.float) < 0.001) motion.float = floatGoal;

    applyGrow();
    applyTransform(now);

    const settled = Math.abs(target.x - current.x) < 0.001 && Math.abs(target.y - current.y) < 0.001;
    if (!o.autoOrbit && !motion.float && settled && springIdle && introProgress >= 1) {
      frameId = 0;
      return;
    }
    frameId = requestAnimationFrame(tick);
  };

  const start = () => {
    if (frameId || !visible) return;
    lastTime = 0;
    frameId = requestAnimationFrame(tick);
  };

  const handlePointerMove = event => {
    const rect = root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    activePointer = true;
    const x = clamp((event.clientX - (rect.left + rect.width / 2)) / (rect.width * 0.8), -1, 1);
    const y = clamp((event.clientY - (rect.top + rect.height / 2)) / (rect.height * 0.8), -1, 1);
    target.x = baseRotation.x - y * safeTilt;
    target.y = baseRotation.y + x * safeTilt;
    start();
  };

  const handlePointerLeave = () => {
    activePointer = false;
    target.x = baseRotation.x;
    target.y = baseRotation.y;
    start();
  };

  const handlePointerOut = event => {
    if (!event.relatedTarget) handlePointerLeave();
  };

  const isHoverPointer = event => event.pointerType === 'mouse' || event.pointerType === 'pen';

  const handleEnter = event => {
    if (!isHoverPointer(event)) return;
    hovered = true;
    start();
  };
  const handleLeave = () => {
    hovered = false;
    pressed = false;
    start();
  };
  const handleDown = () => {
    pressed = true;
    start();
  };
  const handleUp = event => {
    pressed = false;
    if (!isHoverPointer(event)) hovered = false;
    start();
  };

  if (canTrackPointer) {
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerout', handlePointerOut);
    window.addEventListener('blur', handlePointerLeave);
  }
  if (listensToHover) {
    root.addEventListener('pointerenter', handleEnter);
    root.addEventListener('pointerleave', handleLeave);
    root.addEventListener('pointerdown', handleDown);
    root.addEventListener('pointerup', handleUp);
    root.addEventListener('pointercancel', handleLeave);
  }

  const observer =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          if (visible) start();
          else stop();
        });
  observer?.observe(root);

  const resizeObserver =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          size = root.offsetHeight;
        });
  resizeObserver?.observe(root);

  applyGrow();
  applyTransform();
  start();

  return {
    destroy() {
      if (canTrackPointer) {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerout', handlePointerOut);
        window.removeEventListener('blur', handlePointerLeave);
      }
      if (listensToHover) {
        root.removeEventListener('pointerenter', handleEnter);
        root.removeEventListener('pointerleave', handleLeave);
        root.removeEventListener('pointerdown', handleDown);
        root.removeEventListener('pointerup', handleUp);
        root.removeEventListener('pointercancel', handleLeave);
      }
      observer?.disconnect();
      resizeObserver?.disconnect();
      stop();
    }
  };
}
