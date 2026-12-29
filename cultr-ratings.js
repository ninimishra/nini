// Cultr ratings: your heart ratings for finds, kept in this browser
// (localStorage), plus the house settings for the PeekRating hearts.
// Used by finds.js (a rating under every find) and ratings.js (My ratings).

import { mountPeekRating } from './peek-rating.js';

const KEY = 'cultr-ratings-v1';

export const HEARTS = 3;

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}
function write(all) {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch (error) {
    console.error('Could not save rating:', error);
  }
}

export function getRatings() {
  return read();
}

export function getRating(id) {
  return read()[id]?.value || 0;
}

// value 0 clears the rating. `item` is a small snapshot (no photo) so the
// ratings page still has a name and price if the find is later deleted.
export function setRating(id, value, item = {}) {
  const all = read();
  if (!value) delete all[id];
  else {
    all[id] = {
      value,
      name: item.name || '',
      price: item.price || '',
      caption: item.caption || '',
      link: item.link || '',
      weekOf: item.weekOf || '',
      ratedAt: Date.now()
    };
  }
  write(all);
}

// Hearts in the house style: 3 of them, the tip only on the third ("LOVE").
export function mountHearts(element, id, item, onChange) {
  return mountPeekRating(element, {
    value: getRating(id),
    count: HEARTS,
    shape: 'heart',
    labels: ['', '', 'LOVE'],
    activeColor: '#fedc98',
    idleColor: '#fdf7fa',
    tipColor: '#202023',
    tipTextColor: '#f5f5f5',
    size: 32,
    lift: 15,
    magnify: 1.15,
    riseDuration: 320,
    popScale: 1.3,
    showTip: true,
    allowClear: true,
    ariaLabel: `Rate ${item.name || 'this find'}`,
    onChange: value => {
      setRating(id, value, item);
      onChange?.(value);
    }
  });
}
