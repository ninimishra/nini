// ---- Cultr: My ratings page ----
// Everything you've rated with hearts on the finds page, grouped by how many
// hearts you gave it (3 = LOVE first). Ratings live in this browser; the
// pictures are looked up from the finds in Firestore when they can be.

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";
import { getFirestore, collection, getDocs } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js";
import { mountGlass } from './glass.js';
import { getRatings, mountHearts, HEARTS } from './cultr-ratings.js';
import { coverOf } from './finds-data.js';

const app = initializeApp({
  apiKey: "AIzaSyDk2Fg3iuYJ-j4a07n2jS1UeUy1FjfaVgk",
  authDomain: "nini-c040c.firebaseapp.com",
  projectId: "nini-c040c",
  storageBucket: "nini-c040c.firebasestorage.app",
  messagingSenderId: "496460943549",
  appId: "1:496460943549:web:67d169ef2395e6b3f0a7d4",
  measurementId: "G-LH3L0P142P"
});
const db = getFirestore(app);

const groupsEl = document.getElementById('ratingGroups');
const emptyEl = document.getElementById('ratingsEmpty');
const GROUP_TITLES = { 3: 'Love', 2: 'Really like', 1: 'Like' };

let finds = new Map();   // id -> live data from Firestore (has the photo)
let mounted = [];

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
const safeUrl = url => {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
};

function card(id, saved, index) {
  const data = { ...saved, ...(finds.get(id) || {}) };
  const article = el('article', 'find-item');
  article.style.setProperty('--i', index);
  const link = el('a', 'find-link');
  link.href = `find.html?id=${encodeURIComponent(id)}`;
  const photo = el('span', 'find-photo');
  const cover = coverOf(data);
  if (cover) {
    const img = el('img');
    img.src = cover;
    img.alt = data.name || 'Find';
    img.loading = 'lazy';
    photo.append(img);
  } else {
    photo.classList.add('is-empty');
  }
  link.append(photo);
  article.append(link);

  const rating = el('div', 'find-rating');
  article.append(rating);
  // changing a rating here moves the item to its new group
  mounted.push({ destroy: mountHearts(rating, id, data, () => setTimeout(render, 450)).destroy });

  const text = el('a', 'find-link find-text');
  text.href = link.href;
  const row = el('div', 'find-row');
  row.append(el('h3', 'find-name', data.name || 'Untitled find'));
  if (data.price) row.append(el('span', 'find-price', data.price));
  text.append(row);
  if (data.caption) text.append(el('p', 'find-caption', data.caption));
  article.append(text);

  const shop = safeUrl(data.link || '');
  if (shop) {
    const foot = el('div', 'find-foot');
    const a = el('a', 'find-shop', 'Shop it ↗');
    a.href = shop;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    foot.append(a);
    article.append(foot);
  }

  requestAnimationFrame(() => {
    if (photo.isConnected) mounted.push(mountGlass(photo, { roundness: 0.16, refraction: 0.35, bevel: 0.42, shine: 0.9, frost: 0 }));
  });
  return article;
}

const HEART_PATH =
  'M2 8.69444C2 13.0348 7.58942 17.858 10.4107 19.9677C11.3601 20.6776 12.6399 20.6776 13.5893 19.9677C16.4106 17.858 22 13.0348 22 8.69444C22 5.82563 19.8947 3.5 17 3.5C15.5 3.5 14 4 12 6C10 4 8.5 3.5 7 3.5C4.10526 3.5 2 5.82563 2 8.69444Z';
const heartIcons = (lit, total) =>
  Array.from({ length: total }, (_, i) =>
    `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="${HEART_PATH}" fill="${i < lit ? '#fedc98' : '#fdf7fa'}" stroke="${i < lit ? '#c9a24f' : 'rgba(26,23,18,0.22)'}" stroke-width="1.5" stroke-linejoin="round"/></svg>`
  ).join('');

// three fixed sections, in order: 1 heart, 2 hearts, 3 hearts (Love)
function render() {
  mounted.forEach(m => m.destroy());
  mounted = [];
  groupsEl.replaceChildren();
  const ratings = Object.entries(getRatings());
  emptyEl.hidden = ratings.length > 0;

  let index = 0;
  for (let hearts = 1; hearts <= HEARTS; hearts++) {
    const group = ratings
      .filter(([, r]) => r.value === hearts)
      .sort((a, b) => (b[1].ratedAt || 0) - (a[1].ratedAt || 0));

    const section = el('section', `rating-section rating-section--${hearts}`);
    section.id = `hearts-${hearts}`;
    const head = el('div', 'rating-head');
    const icons = el('span', 'rating-head-hearts');
    icons.innerHTML = heartIcons(hearts, HEARTS);
    const titles = el('div', 'rating-head-text');
    titles.append(el('h2', 'rating-head-title', `${hearts} heart${hearts === 1 ? '' : 's'}`));
    titles.append(el('span', 'rating-head-sub', GROUP_TITLES[hearts]));
    head.append(icons, titles, el('span', 'rating-head-count', `${group.length} find${group.length === 1 ? '' : 's'}`));
    section.append(head);

    if (group.length) {
      const list = el('div', 'finds-list');
      group.forEach(([id, saved]) => list.append(card(id, saved, index++)));
      section.append(list);
    } else {
      section.append(el('p', 'rating-section-empty', `Nothing with ${hearts} heart${hearts === 1 ? '' : 's'} yet.`));
    }
    groupsEl.append(section);
  }
}

render();
getDocs(collection(db, 'products'))
  .then(snapshot => {
    snapshot.forEach(snap => finds.set(snap.id, snap.data()));
    render();
  })
  .catch(error => console.error('Could not load find pictures:', error));
