// ---- Cultr: TextType ----
// Vanilla-JS port of the React Bits <TextType /> component (JS + CSS
// variant). Same typing machine as the original: human-ish variable speed,
// mistakes that are noticed, erased and corrected, backspace or select
// clearing, fade/blur/rise type effects, and a GSAP cursor that glides to
// each new position and blinks softly. No React.
//
//   import { mountTextType } from './text-type.js';
//   const typer = mountTextType(element, { text: ['Hello', 'world'], loop: false,
//     onFinish: () => { ... } });   // onFinish: last sentence typed (loop off)
//   typer.destroy();
//
// Extra options beyond the React props: onFinish(), and start: false to wait
// for typer.start() (handy for typing several lines one after another).

import { gsap } from 'https://esm.sh/gsap@3.12.5';

const NEIGHBORS = {
  a: 'qwsz', b: 'vghn', c: 'xdfv', d: 'serfcx', e: 'wsdr', f: 'drtgvc', g: 'ftyhbv',
  h: 'gyujnb', i: 'ujko', j: 'huikmn', k: 'jiolm', l: 'kop', m: 'njk', n: 'bhjm',
  o: 'iklp', p: 'ol', q: 'wa', r: 'edft', s: 'awedxz', t: 'rfgy', u: 'yhji',
  v: 'cfgb', w: 'qase', x: 'zsdc', y: 'tghu', z: 'asx',
  0: '9p', 1: '2q', 2: '13w', 3: '24e', 4: '35r', 5: '46t', 6: '57y', 7: '68u', 8: '79i', 9: '80o'
};

const EFFECTS = {
  fade: {
    keyframes: [{ opacity: 0 }, { opacity: 1 }],
    options: { duration: 360, easing: 'cubic-bezier(0.25, 1, 0.5, 1)' }
  },
  blur: {
    keyframes: [{ opacity: 0, filter: 'blur(0.3em)' }, { opacity: 1, filter: 'blur(0em)' }],
    options: { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
  },
  rise: {
    keyframes: [{ opacity: 0, top: '0.6em' }, { opacity: 1, top: '0em' }],
    options: { duration: 480, easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)' }
  }
};

const graphemes = value => {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value), part => part.segment);
  }
  return Array.from(value);
};

const typoFor = char => {
  const keys = NEIGHBORS[char.toLowerCase()];
  if (!keys) return null;
  const pick = keys[Math.floor(Math.random() * keys.length)];
  return char === char.toLowerCase() ? pick : pick.toUpperCase();
};

const span = (className, text) => {
  const node = document.createElement('span');
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

export function mountTextType(root, opts = {}) {
  const {
    text,
    typingSpeed = 50,
    initialDelay = 0,
    pauseDuration = 2000,
    deletingSpeed = 30,
    deleteMode = 'backspace',
    loop = true,
    className = '',
    showCursor = true,
    hideCursorWhileTyping = false,
    cursorStyle = 'character',
    cursorCharacter = '|',
    cursorColor = 'currentColor',
    cursorClassName = '',
    cursorBlinkDuration = 0.5,
    cursorGlide = true,
    typeEffect = 'none',
    mistakes = 0,
    prefix = '',
    prefixColor = 'currentColor',
    textColors = [],
    variableSpeed,
    onSentenceComplete,
    onFinish,
    startOnVisible = false,
    reverseMode = false,
    start: autoStart = true
  } = opts;

  if (!root) return { start() {}, setCursor() {}, destroy() {} };

  const textArray = Array.isArray(text) ? text.map(String) : [String(text ?? '')];
  const minSpeed = variableSpeed?.min ?? typingSpeed;
  const maxSpeed = variableSpeed?.max ?? typingSpeed;
  const pace = (minSpeed + maxSpeed) / 2;
  const glideTime = Math.min(0.18, Math.max(0.06, pace * 0.0016));
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion = motionQuery.matches;

  // ---- state (mirrors the React component's useState values) ----
  let textIndex = 0;
  let count = 0;
  let selected = 0;
  let typo = null;
  let isDeleting = false;
  let isVisible = false;
  let started = false;
  let finished = false;
  let lastTypo = -1;
  let timeout = 0;
  let destroyed = false;

  // ---- DOM ----
  root.classList.add('text-type');
  className.split(/\s+/).filter(Boolean).forEach(c => root.classList.add(c));
  const sr = span('text-type__sr', prefix + textArray.join(' '));
  const content = span('text-type__content');
  content.setAttribute('aria-hidden', 'true');
  if (prefix) {
    const pre = span('text-type__prefix', prefix);
    pre.style.color = prefixColor;
    content.append(pre);
  }
  const caret = span('text-type__caret', '\u200B');
  const words = span('');
  if (reverseMode) content.append(caret, words);
  else content.append(words, caret);
  root.replaceChildren(sr, content);

  let cursor = null;
  let blink = null;
  if (showCursor) {
    cursor = span(`text-type__cursor text-type__cursor--${cursorStyle} ${cursorClassName}`.trim());
    cursor.setAttribute('aria-hidden', 'true');
    if (cursorColor && cursorColor !== 'currentColor') cursor.style.color = cursorColor;
    blink = span('text-type__blink');
    if (cursorStyle === 'character') blink.textContent = cursorCharacter;
    else blink.append(span('text-type__shape'));
    cursor.append(blink);
    root.append(cursor);
  }

  // ---- cursor blink ----
  let blinkTimeline = null;
  let blinkResume = null;
  const setupBlink = () => {
    blinkTimeline?.kill();
    blinkTimeline = null;
    if (!blink) return;
    gsap.set(blink, { opacity: 1 });
    if (reduceMotion || cursorBlinkDuration <= 0) return;
    const hold = cursorBlinkDuration * 0.7;
    const fade = cursorBlinkDuration * 0.45;
    blinkTimeline = gsap.timeline({ repeat: -1 });
    blinkTimeline
      .to(blink, { opacity: 0, duration: fade, ease: 'sine.inOut' }, hold)
      .to(blink, { opacity: 1, duration: fade, ease: 'sine.inOut' }, hold + fade + cursorBlinkDuration * 0.4);
  };
  setupBlink();

  // ---- cursor placement / glide ----
  let caretPosition = null;
  const placeCursor = instant => {
    if (!cursor) return;
    const x = caret.offsetLeft;
    const y = caret.offsetTop;
    const last = caretPosition;
    if (last && Math.abs(last.x - x) < 0.5 && Math.abs(last.y - y) < 0.5) return;
    caretPosition = { x, y };
    if (instant || !last || !cursorGlide || reduceMotion || Math.abs(last.y - y) > 1) {
      gsap.killTweensOf(cursor);
      gsap.set(cursor, { x, y });
    } else {
      gsap.to(cursor, { x, y, duration: glideTime, ease: 'power3.out', overwrite: true });
    }
    if (instant || !blinkTimeline || !blink) return;
    blinkTimeline.pause();
    blinkResume?.kill();
    gsap.to(blink, { opacity: 1, duration: 0.12, ease: 'power1.out' });
    blinkResume = gsap.delayedCall(0.12, () => blinkTimeline?.restart());
  };

  // ---- render: keyed so only newly typed characters animate in ----
  const nodes = new Map();
  const animateChar = node => {
    const effect = EFFECTS[typeEffect];
    if (!effect || reduceMotion || typeof node.animate !== 'function') return;
    node.animate(effect.keyframes, effect.options);
  };

  function render() {
    const index = textIndex % textArray.length;
    const chars = graphemes(textArray[index]);
    const total = chars.length;
    const shown = Math.min(count, total);
    const start = reverseMode ? total - shown : 0;
    const marked = Math.min(selected, shown);

    const want = chars.slice(start, start + shown).map((char, i) => ({
      key: `${index}:${start + i}`,
      char,
      selected: reverseMode ? i < marked : i >= shown - marked
    }));
    const mistyped = (typo?.tail ?? []).map((char, i) => ({ key: `typo-${i}:${char}`, char, selected: false }));
    if (reverseMode) mistyped.reverse();
    const list = reverseMode ? [...mistyped, ...want] : [...want, ...mistyped];

    const keep = new Set(list.map(item => item.key));
    for (const [key, node] of nodes) {
      if (!keep.has(key)) {
        node.remove();
        nodes.delete(key);
      }
    }
    let previous = null;
    list.forEach(item => {
      let node = nodes.get(item.key);
      const fresh = !node;
      if (fresh) {
        node = span('text-type__char', item.char);
        nodes.set(item.key, node);
      }
      node.classList.toggle('text-type__char--selected', item.selected);
      const anchor = previous ? previous.nextSibling : words.firstChild;
      if (anchor !== node) words.insertBefore(node, anchor);
      if (fresh) animateChar(node);
      previous = node;
    });

    words.style.color = textColors.length ? textColors[index % textColors.length] : 'inherit';
    const typing = shown < total || isDeleting || typo !== null;
    cursor?.classList.toggle('text-type__cursor--hidden', hideCursorWhileTyping && typing);
    placeCursor(false);
  }

  // ---- the typing machine: one step per timeout, like the React effect ----
  const speed = () => minSpeed + Math.random() * (maxSpeed - minSpeed);
  const wait = (ms, next) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => {
      if (destroyed) return;
      next();
      render();
      step();
    }, ms);
  };

  function step() {
    if (!isVisible || !started || destroyed) return;
    const index = textIndex % textArray.length;
    const chars = graphemes(textArray[index]);
    const total = chars.length;
    const shown = Math.min(count, total);

    if (!isDeleting) {
      if (typo) {
        if (reduceMotion) wait(0, () => { typo = null; });
        else if (!typo.fixing) {
          if (typo.tail.length < typo.plan.length) {
            wait(speed(), () => { typo = { ...typo, tail: typo.plan.slice(0, typo.tail.length + 1) }; });
          } else {
            wait(260 + Math.random() * 320, () => { typo = { ...typo, fixing: true }; });
          }
        } else if (typo.tail.length) {
          wait(Math.max(45, deletingSpeed), () => { typo = { ...typo, tail: typo.tail.slice(0, -1) }; });
        } else {
          wait(90 + Math.random() * 140, () => { typo = null; });
        }
      } else if (shown < total) {
        const lead = shown === 0 ? initialDelay : 0;
        const next = reverseMode ? total - shown - 1 : shown;
        const wrong = mistakes > 0 && shown > 0 && lastTypo !== next ? typoFor(chars[next]) : null;
        if (reduceMotion) {
          wait(lead, () => { count = total; });
        } else if (wrong && Math.random() < Math.min(1, mistakes) * 0.16) {
          lastTypo = next;
          const plan = [wrong];
          const follow = chars[reverseMode ? next - 1 : next + 1];
          if (follow && follow.trim() && Math.random() < 0.4) plan.push(follow);
          wait(lead + speed(), () => { typo = { plan, tail: [wrong], fixing: false }; });
        } else {
          wait(lead + speed(), () => { count = shown + 1; });
        }
      } else if (loop || index < textArray.length - 1) {
        wait(pauseDuration, () => { isDeleting = true; });
      } else if (!finished) {
        finished = true;
        onFinish?.();
      }
    } else if (shown > 0) {
      if (reduceMotion) wait(0, () => { count = 0; });
      else if (deleteMode === 'select') {
        if (selected < shown) wait(deletingSpeed, () => { selected += 1; });
        else wait(Math.max(160, deletingSpeed * 8), () => { selected = 0; count = 0; });
      } else {
        wait(deletingSpeed, () => { count = shown - 1; });
      }
    } else {
      onSentenceComplete?.(textArray[index], index);
      lastTypo = -1;
      selected = 0;
      isDeleting = false;
      textIndex = (index + 1) % textArray.length;
      render();
      step();
    }
  }

  // ---- visibility, resize, reduced motion ----
  let observer = null;
  if (startOnVisible) {
    observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      isVisible = true;
      observer.disconnect();
      step();
    }, { threshold: 0.1 });
    observer.observe(root);
  } else {
    isVisible = true;
  }

  const resizer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => placeCursor(true)) : null;
  resizer?.observe(root);

  const onMotion = () => {
    reduceMotion = motionQuery.matches;
    setupBlink();
  };
  motionQuery.addEventListener('change', onMotion);

  render();
  placeCursor(true);

  const api = {
    start() {
      if (started) return;
      started = true;
      step();
    },
    // show or hide the cursor without stopping the typing (for multi-line use)
    setCursor(visible) {
      if (cursor) cursor.style.display = visible ? '' : 'none';
      if (visible) {
        caretPosition = null;
        placeCursor(true);
      }
    },
    destroy() {
      destroyed = true;
      clearTimeout(timeout);
      observer?.disconnect();
      resizer?.disconnect();
      motionQuery.removeEventListener('change', onMotion);
      blinkTimeline?.kill();
      blinkResume?.kill();
      if (blink) gsap.killTweensOf(blink);
      if (cursor) gsap.killTweensOf(cursor);
      root.replaceChildren();
    }
  };
  if (autoStart) api.start();
  return api;
}
