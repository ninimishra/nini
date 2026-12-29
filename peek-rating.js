// PeekRating — vanilla ES module port of the React Bits component
// (JS + CSS variant). A row of hearts / stars / bolts: hovering lifts the
// glyphs up to the pointer with a little tip showing the label, clicking
// commits the rating with a pop. Same behaviour and styling as the original;
// the Hugeicons glyphs are inlined so there is no React or icon package.
//
//   import { mountPeekRating } from './peek-rating.js';
//   mountPeekRating(element, { value: 0, shape: 'heart', onChange: v => … });
//
// Returns { setValue(n), getValue(), destroy() }. Styles: peek-rating.css.

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

// Hugeicons free icons (MIT): FavouriteIcon, StarIcon, FlashIcon
const SHAPES = {
  heart:
    'M2 8.69444C2 13.0348 7.58942 17.858 10.4107 19.9677C11.3601 20.6776 12.6399 20.6776 13.5893 19.9677C16.4106 17.858 22 13.0348 22 8.69444C22 5.82563 19.8947 3.5 17 3.5C15.5 3.5 14 4 12 6C10 4 8.5 3.5 7 3.5C4.10526 3.5 2 5.82563 2 8.69444Z',
  star:
    'M12.7972 2.90494C13.2554 3.57043 13.9479 4.70769 14.6514 6.04507C15.1942 7.07701 15.4657 7.59298 15.8551 7.86959C16.2444 8.14621 16.812 8.2313 17.9472 8.40149C19.5204 8.63736 20.6806 8.89214 21.3467 9.05516C21.735 9.15017 21.9976 9.50036 21.9976 9.9001C21.9976 10.1262 21.9127 10.344 21.7606 10.5113C21.0637 11.2777 20.3487 12.0836 19.4701 12.961C18.605 13.8249 18.1724 14.2569 18.0253 14.7261C17.8781 15.1954 17.9834 15.7792 18.1939 16.9469C18.3735 17.9433 18.5569 19.1306 18.6921 20.4219C18.7528 21.0024 18.2921 21.5 17.7085 21.5C17.6522 21.5 17.5967 21.4962 17.542 21.4824C17.0502 21.3578 15.919 20.7845 14.1246 19.7243C13.0722 19.1025 12.5461 18.7917 11.9993 18.7917C11.4526 18.7917 10.9265 19.1026 9.87427 19.7244C8.08025 20.7845 6.94977 21.3578 6.45797 21.4824C6.40334 21.4962 6.34784 21.5 6.29148 21.5C5.70788 21.5 5.24716 21.0024 5.30793 20.4219C5.44314 19.1306 5.6265 17.9433 5.80612 16.9469C6.01661 15.7792 6.12186 15.1954 5.97471 14.7261C5.82756 14.2569 5.395 13.8249 4.52987 12.961C3.65132 12.0836 2.93633 11.2777 2.23944 10.5113C2.08729 10.344 2.00244 10.1262 2.00244 9.9001C2.00244 9.50036 2.265 9.15017 2.65328 9.05516C3.31945 8.89214 4.4796 8.63736 6.05284 8.40149C7.18801 8.2313 7.75559 8.14621 8.14498 7.86958C8.53437 7.59295 8.80577 7.07698 9.34859 6.04505C10.0521 4.70768 10.7445 3.57044 11.2026 2.90495C11.3825 2.64364 11.6827 2.5 11.9999 2.5C12.3171 2.5 12.6173 2.64364 12.7972 2.90494Z',
  bolt:
    'M5.22576 11.3294L12.224 2.34651C12.7713 1.64397 13.7972 2.08124 13.7972 3.01707V9.96994C13.7972 10.5305 14.1995 10.985 14.6958 10.985H18.0996C18.8729 10.985 19.2851 12.0149 18.7742 12.6706L11.776 21.6535C11.2287 22.356 10.2028 21.9188 10.2028 20.9829V14.0301C10.2028 13.4695 9.80048 13.015 9.3042 13.015H5.90035C5.12711 13.015 4.71494 11.9851 5.22576 11.3294Z'
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const glyphSvg = (shape, size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor">` +
  `<path d="${SHAPES[shape] || SHAPES.star}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const DEFAULTS = {
  value: undefined,
  defaultValue: 0,
  onChange: null,
  onPreview: null,
  count: 5,
  shape: 'star',
  labels: [],
  activeColor: '#ffb627',
  idleColor: '#52525b',
  tipColor: '#202023',
  tipTextColor: '#f5f5f5',
  size: 28,
  lift: 6,
  magnify: 1.15,
  riseDuration: 320,
  popScale: 1.3,
  showTip: true,
  allowClear: true,
  readOnly: false,
  disabled: false,
  ariaLabel: 'Rating'
};

export function mountPeekRating(root, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const { count, labels, size, lift, magnify, popScale, showTip, allowClear, readOnly, disabled } = o;
  let value = clamp(o.value ?? o.defaultValue, 0, count);
  const interactive = !readOnly && !disabled;
  const st = { hover: null, pressing: false, pointerId: null, settled: false, rect: null, rtl: false };

  // ---- DOM ----
  const tipHeight = clamp(Math.round(size * 0.72), 25, 34);
  const tipRoom = interactive && showTip ? tipHeight + Math.max(0, magnify - 1) * size + 5 : 0;
  root.classList.add('peek-rating');
  root.setAttribute('role', readOnly ? 'img' : 'radiogroup');
  if (disabled) root.setAttribute('aria-disabled', 'true');
  const vars = {
    '--pr-active': o.activeColor,
    '--pr-idle': o.idleColor,
    '--pr-tip': o.tipColor,
    '--pr-tip-height': `${tipHeight}px`,
    '--pr-tip-text': o.tipTextColor,
    '--pr-size': `${size}px`,
    '--pr-gap': `${Math.round(size * 0.22)}px`,
    '--pr-room': `${lift + tipRoom}px`,
    '--pr-rise': `${o.riseDuration}ms`
  };
  Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));

  const row = document.createElement('div');
  row.className = 'peek-rating__row';
  let tip = null;
  if (interactive && showTip) {
    tip = document.createElement('span');
    tip.className = 'peek-rating__tip';
    tip.setAttribute('aria-hidden', 'true');
    row.append(tip);
  }
  const stars = [];
  const lifts = [];
  const glyphs = [];
  for (let i = 0; i < count; i++) {
    const star = document.createElement(readOnly ? 'span' : 'button');
    star.className = 'peek-rating__star';
    if (!readOnly) {
      star.type = 'button';
      star.setAttribute('role', 'radio');
      star.setAttribute('aria-label', labels[i] ? `${i + 1} of ${count}, ${labels[i]}` : `${i + 1} of ${count}`);
      star.addEventListener('click', e => {
        // keyboard / assistive "click" (no pointer press)
        if (interactive && e.detail === 0) commit(allowClear && value === i + 1 ? 0 : i + 1, false);
      });
    } else {
      star.setAttribute('aria-hidden', 'true');
    }
    const liftEl = document.createElement('span');
    liftEl.className = 'peek-rating__lift';
    const glyph = document.createElement('span');
    glyph.className = 'peek-rating__glyph';
    glyph.innerHTML = glyphSvg(o.shape, size);
    liftEl.append(glyph);
    star.append(liftEl);
    row.append(star);
    stars.push(star);
    lifts.push(liftEl);
    glyphs.push(glyph);
  }
  root.replaceChildren(row);

  function syncAria() {
    if (readOnly) {
      root.setAttribute('aria-label', `${value} of ${count}`);
    } else {
      root.setAttribute('aria-label', o.ariaLabel);
    }
    stars.forEach((star, i) => {
      if (!readOnly) star.setAttribute('aria-checked', String(value === i + 1));
      star.tabIndex = !interactive ? -1 : (value === 0 ? i === 0 : value === i + 1) ? 0 : -1;
    });
  }

  function paint() {
    const { hover, settled, rtl } = st;
    const previewing = hover !== null && !settled;
    const shown = previewing ? hover + 1 : value;
    const still = reducedMotion();
    for (let i = 0; i < count; i++) {
      const lifted = previewing && !still && i <= hover;
      lifts[i].style.transform = lifted
        ? `translateY(${-lift * Math.max(0.25, 1 - (hover - i) * 0.22)}px) scale(${i === hover ? magnify : 1})`
        : 'translateY(0px) scale(1)';
      glyphs[i].dataset.lit = String(i < shown);
    }
    if (!tip) return;
    // a glyph with an empty label ('') shows no tip at all
    const label = labels.length ? labels[hover] : undefined;
    const silent = previewing && labels.length > 0 && !label;
    if (previewing && showTip && !silent) {
      const slot = row.clientWidth / count || size;
      const visual = rtl ? count - 1 - hover : hover;
      const wasHidden = tip.dataset.show !== 'true';
      if (wasHidden) tip.style.transition = 'none';
      tip.textContent = label ?? String(hover + 1);
      tip.style.transform = `translate(calc(${slot * (visual + 0.5)}px - 50%), 0)`;
      if (wasHidden) {
        void tip.offsetWidth;
        tip.style.transition = '';
      }
      tip.dataset.show = 'true';
    } else {
      tip.dataset.show = 'false';
    }
  }

  function setHover(index) {
    if (index === st.hover) return;
    st.hover = index;
    if (index !== null) st.settled = false;
    paint();
    o.onPreview?.(index === null ? null : index + 1);
  }

  function measure() {
    st.rect = row.getBoundingClientRect();
    st.rtl = getComputedStyle(row).direction === 'rtl';
  }

  function indexAt(x, y) {
    const { rect, pressing, rtl } = st;
    if (!rect || !rect.width) return null;
    if (pressing && (y < rect.top - size || y > rect.bottom + size)) return null;
    const index = clamp(Math.floor(((x - rect.left) / rect.width) * count), 0, count - 1);
    return rtl ? count - 1 - index : index;
  }

  function commit(next, pop = true) {
    value = next;
    o.onChange?.(next);
    st.settled = true;
    syncAria();
    paint();
    const glyph = glyphs[next - 1];
    if (pop && next > 0 && popScale > 1 && glyph && typeof glyph.animate === 'function' && !reducedMotion()) {
      glyph.getAnimations().forEach(animation => animation.cancel());
      glyph.animate(
        [
          { transform: 'scale(1)', easing: EASE_OUT },
          { transform: `scale(${popScale})`, offset: 0.35, easing: EASE_OUT },
          { transform: 'scale(1)' }
        ],
        { duration: 300 }
      );
    }
  }

  const onEnter = e => {
    if (!interactive || e.pointerType !== 'mouse') return;
    root.removeAttribute('data-instant');
    measure();
  };
  const onDown = e => {
    if (!interactive || e.button !== 0 || st.pointerId !== null) return;
    root.removeAttribute('data-instant');
    try {
      row.setPointerCapture(e.pointerId);
    } catch {
      /* capture is optional */
    }
    st.pointerId = e.pointerId;
    st.pressing = true;
    measure();
    setHover(indexAt(e.clientX, e.clientY));
  };
  const onMove = e => {
    if (!interactive) return;
    if (e.pointerType !== 'mouse' && !st.pressing) return;
    if (st.pressing && e.pointerId !== st.pointerId) return;
    if (!st.pressing && !st.rect) measure();
    setHover(indexAt(e.clientX, e.clientY));
  };
  const endPress = e => {
    if (!st.pressing || e.pointerId !== st.pointerId) return;
    const hover = st.hover;
    st.pressing = false;
    st.pointerId = null;
    if (e.type === 'pointerup' && hover !== null) {
      const next = hover + 1;
      commit(allowClear && next === value ? 0 : next);
    }
    if (e.type !== 'pointerup' || e.pointerType !== 'mouse') setHover(null);
  };
  const onLeave = () => {
    if (!st.pressing) setHover(null);
  };
  const onKey = e => {
    if (!interactive) return;
    const min = allowClear ? 0 : 1;
    let next;
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowLeft': {
        const rtl = getComputedStyle(root).direction === 'rtl';
        next = clamp(value + ((e.key === 'ArrowRight') !== rtl ? 1 : -1), min, count);
        break;
      }
      case 'ArrowUp':
        next = clamp(value + 1, min, count);
        break;
      case 'ArrowDown':
        next = clamp(value - 1, min, count);
        break;
      case 'Home':
        next = 1;
        break;
      case 'End':
        next = count;
        break;
      case 'Backspace':
      case 'Delete':
        if (!allowClear) return;
        next = 0;
        break;
      case ' ':
      case 'Enter': {
        const index = stars.indexOf(e.target);
        if (index === -1) return;
        next = allowClear && index + 1 === value ? 0 : index + 1;
        break;
      }
      default:
        return;
    }
    e.preventDefault();
    root.setAttribute('data-instant', 'true');
    st.hover = null;
    commit(next, false);
    stars[Math.max(next, 1) - 1]?.focus();
  };
  const reset = () => {
    st.pressing = false;
    st.pointerId = null;
    setHover(null);
  };
  const onVisibility = () => {
    if (document.hidden) reset();
  };

  row.addEventListener('pointerenter', onEnter);
  row.addEventListener('pointerdown', onDown);
  row.addEventListener('pointermove', onMove);
  row.addEventListener('pointerup', endPress);
  row.addEventListener('pointercancel', endPress);
  row.addEventListener('lostpointercapture', endPress);
  row.addEventListener('pointerleave', onLeave);
  if (!readOnly) root.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('blur', reset);

  syncAria();
  paint();

  return {
    getValue: () => value,
    setValue(next) {
      value = clamp(next, 0, count);
      st.settled = true;
      syncAria();
      paint();
    },
    destroy() {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', reset);
      root.removeEventListener('keydown', onKey);
      root.replaceChildren();
    }
  };
}
