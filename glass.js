// Glass — the clear liquid-glass surface from React Bits' GlassIcons
// (its plate="none" mode), as a plain ES module you can put on any element.
// The element keeps its own content (e.g. an <img>); a glass layer sits on
// top that refracts that content around a curved rim, with a soft shade on
// the far edge and light catching the near edge, plus a little press-in on
// click. Refraction uses an SVG displacement filter (Chromium browsers);
// Safari/Firefox still get the rim light and shade, just without the bend.
//
//   import { mountGlass } from './glass.js';
//   mountGlass(element, { roundness: 0.16, refraction: 0.8, bevel: 0.6 });
//
// Returns { refresh(), destroy() }.

const MAPS = new Map();
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
let filterCount = 0;

// maps work for any rectangle, so a glass box can take a picture's own shape
const buildMaps = (width, height, radius, bevel) => {
  const key = `${width}x${height}:${radius}:${bevel}`;
  if (MAPS.has(key)) return MAPS.get(key);
  // big panels get a lower-resolution map so building it stays quick
  const res = Math.min(2, Math.sqrt(1200000 / Math.max(1, width * height)));
  const w = Math.max(8, Math.round(width * res));
  const h = Math.max(8, Math.round(height * res));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const refraction = ctx.createImageData(w, h);
  const shine = ctx.createImageData(w, h);
  const shade = ctx.createImageData(w, h);
  const r = Math.min(radius * res, w / 2, h / 2);
  const band = Math.max(1, bevel * res);
  const halfX = w / 2;
  const halfY = h / 2;
  const lx = -0.55;
  const ly = -0.83;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - halfX;
      const py = y + 0.5 - halfY;
      const qx = Math.abs(px) - (halfX - r);
      const qy = Math.abs(py) - (halfY - r);
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const distance = Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
      let nx = 0;
      let ny = 0;
      if (qx > 0 && qy > 0) {
        const length = Math.hypot(ox, oy) || 1;
        nx = (ox / length) * Math.sign(px);
        ny = (oy / length) * Math.sign(py);
      } else if (qx > qy) {
        nx = Math.sign(px);
      } else {
        ny = Math.sign(py);
      }
      const inside = -distance;
      const t = inside >= band ? 0 : inside <= 0 ? 1 : 1 - inside / band;
      const slope = Math.pow(t, 2.2);
      const i = (y * w + x) * 4;
      refraction.data[i] = Math.round(128 + 127 * nx * slope);
      refraction.data[i + 1] = Math.round(128 + 127 * ny * slope);
      refraction.data[i + 2] = 128;
      refraction.data[i + 3] = 255;
      const facing = nx * lx + ny * ly;
      const edge = inside <= 0 ? 0 : Math.min(1, inside / (1.2 * res));
      const glow = (Math.max(0, facing) * 0.95 + Math.max(0, -facing) * 0.35) * t * t * t * edge;
      shine.data[i] = 255;
      shine.data[i + 1] = 255;
      shine.data[i + 2] = 255;
      shine.data[i + 3] = Math.round(255 * Math.min(1, glow));
      const dim = (Math.max(0, -facing) * 0.75 + 0.25) * t * t * edge;
      shade.data[i + 3] = Math.round(255 * Math.min(1, dim));
    }
  }
  ctx.putImageData(refraction, 0, 0);
  const refractionUrl = canvas.toDataURL();
  ctx.putImageData(shine, 0, 0);
  const shineUrl = canvas.toDataURL();
  ctx.putImageData(shade, 0, 0);
  const shadeUrl = canvas.toDataURL();
  const maps = { refractionUrl, shineUrl, shadeUrl };
  MAPS.set(key, maps);
  return maps;
};

const supportsLiquid = () => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const agent = navigator.userAgent;
  const safari = /Safari/.test(agent) && !/Chrome|Chromium|Edg/.test(agent);
  if (safari || /Firefox/.test(agent)) return false;
  return window.CSS?.supports?.('backdrop-filter', 'url(#a)') ?? false;
};


const SVG_NS = 'http://www.w3.org/2000/svg';

function buildFilter(id, maps, width, height, strength, split, blur) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'glass-defs');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const channel = (name, scale, matrix) => `
      <feDisplacementMap in="SourceGraphic" in2="map" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="shift${name}"/>
      <feColorMatrix in="shift${name}" type="matrix" values="${matrix}" result="${name}"/>`;
  svg.innerHTML = `
    <filter id="${id}" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
      <feImage href="${maps.refractionUrl}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" result="map"/>
      ${channel('red', -strength * 2 - split * 2, '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0')}
      ${channel('green', -strength * 2, '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0')}
      ${channel('blue', -strength * 2 + split * 2, '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0')}
      <feBlend in="red" in2="green" mode="screen" result="redGreen"/>
      <feBlend in="redGreen" in2="blue" mode="screen" result="glass"/>
      ${blur > 0 ? `<feGaussianBlur in="glass" stdDeviation="${blur.toFixed(2)}"/>` : ''}
    </filter>`;
  return svg;
}

const DEFAULTS = {
  roundness: 0.6,   // 0 square .. 1 circle
  refraction: 0.8,  // how strongly the rim bends what is behind it
  bevel: 0.6,       // width of the curved edge, 0..1
  dispersion: 0,    // rainbow fringing at the edge, 0..1
  frost: 0,         // blur of what is behind, 0..1 (0 keeps a photo sharp)
  shine: 0.85,      // light on the rim, 0..1
  shade: 0.22,      // dark side of the rim (0.22 light pages, 0.35 dark)
  tint: '#ffffff',
  tintOpacity: 0.06,
  press: true       // pushes in slightly on click
};

export function mountGlass(host, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const liquid = supportsLiquid();
  const id = `cultr-glass-${++filterCount}`;

  host.classList.add('glass');
  const layer = document.createElement('span');
  layer.className = 'glass-layer';
  layer.setAttribute('aria-hidden', 'true');
  const shadeEl = document.createElement('span');
  shadeEl.className = 'glass-shade';
  const shineEl = document.createElement('span');
  shineEl.className = 'glass-shine';
  layer.append(shadeEl, shineEl);
  host.append(layer);
  host.style.setProperty('--glass-tint', `color-mix(in srgb, ${o.tint} ${Math.round(clamp(o.tintOpacity, 0, 1) * 100)}%, transparent)`);
  host.style.setProperty('--glass-shine', clamp(o.shine, 0, 1));
  host.style.setProperty('--glass-shade', clamp(o.shade, 0, 1));

  let svg = null;
  let lastKey = '';

  const refresh = () => {
    const width = Math.max(24, Math.round(host.clientWidth));
    const height = Math.max(24, Math.round(host.clientHeight));
    const size = Math.min(width, height);
    const radius = Math.round((size / 2) * clamp(o.roundness, 0, 1));
    const edge = Math.max(2, Math.round(size * 0.26 * clamp(o.bevel, 0, 1)));
    const key = `${width}x${height}:${radius}:${edge}`;
    if (key === lastKey) return;
    lastKey = key;
    const maps = buildMaps(width, height, radius, edge);
    if (!maps) return;
    host.style.setProperty('--glass-radius', `${radius}px`);
    shadeEl.style.backgroundImage = `url(${maps.shadeUrl})`;
    shineEl.style.backgroundImage = `url(${maps.shineUrl})`;
    if (liquid) {
      const strength = size * 0.3 * clamp(o.refraction, 0, 1.5);
      const split = size * 0.07 * clamp(o.dispersion, 0, 1) * clamp(o.refraction, 0, 1.5);
      const blur = clamp(o.frost, 0, 1) * size * 0.06;
      const next = buildFilter(id, maps, width, height, strength, split, blur);
      if (svg) svg.replaceWith(next);
      else document.body.append(next);
      svg = next;
      const filter = `url(#${id}) saturate(1.2) brightness(1.03)`;
      layer.style.backdropFilter = filter;
      layer.style.webkitBackdropFilter = filter;
    } else if (o.frost > 0) {
      const filter = `blur(${(2 + clamp(o.frost, 0, 1) * 10).toFixed(1)}px) saturate(1.4)`;
      layer.style.backdropFilter = filter;
      layer.style.webkitBackdropFilter = filter;
    }
  };

  const down = () => host.classList.add('is-pressed');
  const up = () => host.classList.remove('is-pressed');
  if (o.press) {
    host.addEventListener('pointerdown', down);
    host.addEventListener('pointerup', up);
    host.addEventListener('pointerleave', up);
    host.addEventListener('pointercancel', up);
  }

  const observer = new ResizeObserver(refresh);
  observer.observe(host);
  refresh();

  return {
    refresh() {
      lastKey = '';
      refresh();
    },
    destroy() {
      observer.disconnect();
      host.removeEventListener('pointerdown', down);
      host.removeEventListener('pointerup', up);
      host.removeEventListener('pointerleave', up);
      host.removeEventListener('pointercancel', up);
      layer.remove();
      svg?.remove();
      host.classList.remove('glass', 'is-pressed');
    }
  };
}
