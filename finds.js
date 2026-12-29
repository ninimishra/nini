// ---- Cultr: This Week's Finds page ----
// Public list of weekly finds, grouped by week, newest first. Each item has
// a picture (shown inside a glass square — empty glass until you add one),
// a name, price, shop link, a little caption and a longer description.
// Clicking an item opens find.html?id=… (blank for now).
//
// Items live in the Firestore "products" collection, the same one the old
// 50-slot grid on the journal used, so anyone can read them. When you're
// logged in you get "+ Add a find" and Edit / Delete on each item. Saving
// needs Firestore rules that let you write to "products" (see the note at
// the bottom of this file).

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js";
import { mountGlass } from './glass.js';
import { mountHearts } from './cultr-ratings.js';
import { photosOf, coverIndex, coverOf, MAX_PHOTOS } from './finds-data.js';
import { mountLineSidebar } from './line-sidebar.js';

const firebaseConfig = {
  apiKey: "AIzaSyDk2Fg3iuYJ-j4a07n2jS1UeUy1FjfaVgk",
  authDomain: "nini-c040c.firebaseapp.com",
  projectId: "nini-c040c",
  storageBucket: "nini-c040c.firebasestorage.app",
  messagingSenderId: "496460943549",
  appId: "1:496460943549:web:67d169ef2395e6b3f0a7d4",
  measurementId: "G-LH3L0P142P"
};

// Put your login email(s) here to hide the editing buttons from everyone
// else. Left empty, anyone who is logged in sees them (your Firestore rules
// still decide who can actually save).
const EDITOR_EMAILS = [];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const COLLECTION = 'products';

// ---- elements ----
const $ = id => document.getElementById(id);
const main = $('findsMain');
const weeksEl = $('weeks');
const emptyEl = $('findsEmpty');
const editorBar = $('editorBar');
const weekBtn = $('weekBtn');
const weekBtnLabel = $('weekBtnLabel');
const weekMenu = $('weekMenu');
const loggedInBar = $('loggedInBar');
const accountEmail = $('accountEmail');
const logoutBtn = $('logoutBtn');

const overlay = $('itemOverlay');
const form = $('itemForm');
const formTitle = $('itemFormTitle');
const photosInput = $('itemPhotos');
const photoGrid = $('photoGrid');
const photoAdd = $('photoAdd');
const fields = {
  name: $('itemName'),
  category: $('itemCategory'),
  price: $('itemPrice'),
  week: $('itemWeek'),
  link: $('itemLink'),
  caption: $('itemCaption'),
  description: $('itemDescription')
};
const errorEl = $('itemError');
const submitBtn = $('itemSubmit');

let items = [];          // [{ id, data }]
let isEditor = false;
let editingId = null;     // null = adding a new item
let formPhotos = [];      // pictures in the add/edit form (data URLs)
let formCover = 0;        // which of them is the cover
let glasses = [];         // mounted glass squares, cleaned up on re-render
let hearts = [];          // mounted heart ratings, cleaned up on re-render
let selectedWeek = 'all'; // 'all', or an ISO Monday ('' = undated finds)
let selectedCategory = 'All';
export const CATEGORIES = ['Tops', 'Jackets', 'Bottoms', 'Accessories', 'Shoes', "Bits'n'bobs"];
const PAST_WEEKS = 8;     // how many recent weeks the dropdown always offers

// ---- helpers ----
const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function mondayOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const shift = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - shift);
  return d;
}
function weekTitle(iso) {
  if (!iso) return { title: 'Earlier finds', sub: '' };
  const d = new Date(`${iso}T00:00:00`);
  const pretty = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  if (iso === isoDate(mondayOf(new Date()))) return { title: 'This week', sub: `w/c ${pretty}` };
  return { title: `Week of ${pretty}`, sub: '' };
}
function safeUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
}
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// ---- rendering ----
// ---- jigsaw packing: each card spans as many 4px grid rows as it is tall ----
const ROW = 4;
const packer = new ResizeObserver(entries => entries.forEach(entry => packCard(entry.target)));
function packCard(card) {
  if (!card.isConnected) return;
  const height = card.getBoundingClientRect().height;
  card.style.gridRowEnd = `span ${Math.max(1, Math.ceil(height / ROW))}`;
}

function renderCard(item, index) {
  const { id, data } = item;
  const card = el('article', 'find-item');
  card.style.setProperty('--i', index);

  const link = el('a', 'find-link');
  link.href = `find.html?id=${encodeURIComponent(id)}`;

  const photo = el('span', 'find-photo');
  const cover = coverOf(data);
  if (cover) {
    const img = el('img');
    img.src = cover;
    img.alt = data.name || 'Find';
    img.loading = 'lazy';
    // the glass box takes the picture's own shape, so the whole picture shows
    const fit = () => {
      if (!img.naturalWidth) return;
      const ratio = Math.min(Math.max(img.naturalWidth / img.naturalHeight, 0.45), 2.2);
      photo.style.setProperty('--ratio', String(ratio));
      packCard(card);
    };
    if (img.complete) fit(); else img.addEventListener('load', fit, { once: true });
    photo.append(img);
  } else {
    photo.classList.add('is-empty');
    if (isEditor) photo.append(el('span', 'glass-hint', 'add a picture'));
  }
  link.append(photo);
  card.append(link);

  // heart rating right under the glass square
  const rating = el('div', 'find-rating');
  card.append(rating);
  hearts.push(mountHearts(rating, id, { name: data.name, price: data.price, caption: data.caption, link: data.link, weekOf: data.weekOf }));

  const text = el('a', 'find-link find-text');
  text.href = link.href;
  const row = el('div', 'find-row');
  row.append(el('h3', 'find-name', data.name || 'Untitled find'));
  if (data.price) row.append(el('span', 'find-price', data.price));
  text.append(row);
  if (data.caption) text.append(el('p', 'find-caption', data.caption));
  card.append(text);

  const foot = el('div', 'find-foot');
  const shop = safeUrl(data.link || '');
  if (shop) {
    const a = el('a', 'find-shop', 'Shop it ↗');
    a.href = shop;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    foot.append(a);
  }
  const edit = el('button', 'find-edit', 'Edit');
  edit.type = 'button';
  edit.addEventListener('click', () => openForm(item));
  const del = el('button', 'find-delete', 'Delete');
  del.type = 'button';
  del.addEventListener('click', () => removeItem(item));
  foot.append(edit, del);
  card.append(foot);

  // glass square: a little rounding, the GlassIcons rim and refraction
  requestAnimationFrame(() => {
    if (card.isConnected) { packer.observe(card); packCard(card); }
    if (photo.isConnected) glasses.push(mountGlass(photo, { roundness: 0.16, refraction: 0.35, bevel: 0.42, shine: 0.9, frost: 0 }));
  });
  return card;
}

// every week the dropdown offers: the last PAST_WEEKS weeks (even with no
// finds) plus any older week that has finds; undated finds get their own entry
function weekOptions(visible) {
  const counts = new Map();
  visible.forEach(({ data }) => {
    const key = data.weekOf || '';
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  const monday = mondayOf(new Date());
  for (let i = 0; i < PAST_WEEKS; i++) {
    const d = new Date(monday);
    d.setDate(d.getDate() - i * 7);
    const key = isoDate(d);
    if (!counts.has(key)) counts.set(key, 0);
  }
  return [...counts.entries()]
    .sort((a, b) => (b[0] || '0').localeCompare(a[0] || '0'))
    .map(([key, count]) => ({ key, count, ...weekTitle(key) }));
}

function shortWeek(iso) {
  if (iso === 'all') return 'All weeks';
  if (!iso) return 'Earlier finds';
  const d = new Date(`${iso}T00:00:00`);
  const pretty = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return iso === isoDate(mondayOf(new Date())) ? `This week · ${pretty}` : `Week of ${pretty}`;
}

function renderWeekMenu(options) {
  weekMenu.replaceChildren();
  options.forEach(option => {
    const li = el('li');
    const btn = el('button', 'week-option');
    btn.type = 'button';
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', String(option.key === selectedWeek));
    btn.append(el('span', 'week-option-name', shortWeek(option.key)));
    btn.append(el('span', 'week-option-count', option.count ? `${option.count} find${option.count === 1 ? '' : 's'}` : 'no finds'));
    btn.addEventListener('click', () => {
      selectedWeek = option.key;
      closeWeekMenu();
      render();
      weekBtn.focus();
    });
    li.append(btn);
    weekMenu.append(li);
  });
  weekBtnLabel.textContent = shortWeek(selectedWeek);
}

function render() {
  packer.disconnect();
  glasses.forEach(glass => glass.destroy());
  glasses = [];
  hearts.forEach(heart => heart.destroy());
  hearts = [];
  weeksEl.replaceChildren();

  const visible = items.filter(({ data }) => data.name || photosOf(data).length);
  const options = [{ key: 'all', count: visible.length }, ...weekOptions(visible)];
  if (!options.some(o => o.key === selectedWeek)) selectedWeek = 'all';
  renderWeekMenu(options);

  // newest additions first; filtered by the week dropdown and the category sidebar
  const shown = visible
    .filter(({ data }) => selectedWeek === 'all' || (data.weekOf || '') === selectedWeek)
    .filter(({ data }) => selectedCategory === 'All' || data.category === selectedCategory)
    .sort((a, b) => (b.data.createdAt?.toMillis?.() || 0) - (a.data.createdAt?.toMillis?.() || 0));

  const section = el('section', 'week');
  const label = el('div', 'week-label', selectedCategory === 'All' ? 'All finds' : selectedCategory);
  label.append(el('span', '', `${shortWeek(selectedWeek)} · ${shown.length} find${shown.length === 1 ? '' : 's'}`));
  section.append(label);

  if (shown.length) {
    const list = el('div', 'finds-list');
    shown.forEach((item, index) => list.append(renderCard(item, index)));
    section.append(list);
  } else {
    const what = selectedCategory === 'All' ? 'finds' : selectedCategory.toLowerCase();
    section.append(el('p', 'week-empty', selectedWeek === 'all' ? `No ${what} yet.` : `No ${what} that week.`));
  }
  weeksEl.append(section);
  emptyEl.hidden = true;
}

// ---- category sidebar (LineSidebar) ----
const sidebarItems = ['All', ...CATEGORIES];
mountLineSidebar($('findsSidebar'), {
  items: sidebarItems,
  accentColor: '#da006c',
  textColor: '#111111',
  markerColor: '#111111',
  showIndex: false,
  showMarker: true,
  proximityRadius: 100,
  maxShift: 30,
  falloff: 'sharp',
  markerLength: 35,
  markerGap: 0,
  tickScale: 0.5,
  scaleTick: true,
  itemGap: 20,
  fontSize: 1.1,
  smoothing: 100,
  defaultActive: 0,
  onItemClick: (index, label) => {
    selectedCategory = label;
    render();
  }
});
// make the categories reachable by keyboard too
$('findsSidebar').querySelectorAll('.line-sidebar__item').forEach(li => {
  li.tabIndex = 0;
  li.setAttribute('role', 'button');
  li.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      li.click();
    }
  });
});

// ---- week dropdown ----
function openWeekMenu() {
  weekMenu.hidden = false;
  weekBtn.setAttribute('aria-expanded', 'true');
  (weekMenu.querySelector('[aria-selected="true"]') || weekMenu.querySelector('button'))?.focus();
}
function closeWeekMenu() {
  weekMenu.hidden = true;
  weekBtn.setAttribute('aria-expanded', 'false');
}
weekBtn.addEventListener('click', () => (weekMenu.hidden ? openWeekMenu() : closeWeekMenu()));
document.addEventListener('click', event => {
  if (!weekMenu.hidden && !event.target.closest('.week-picker')) closeWeekMenu();
});
weekMenu.addEventListener('keydown', event => {
  const options = [...weekMenu.querySelectorAll('button')];
  const at = options.indexOf(document.activeElement);
  if (event.key === 'ArrowDown') { event.preventDefault(); options[Math.min(options.length - 1, at + 1)]?.focus(); }
  if (event.key === 'ArrowUp') { event.preventDefault(); options[Math.max(0, at - 1)]?.focus(); }
  if (event.key === 'Escape') { closeWeekMenu(); weekBtn.focus(); }
});

async function load() {
  try {
    const snapshot = await getDocs(collection(db, COLLECTION));
    items = [];
    snapshot.forEach(snap => items.push({ id: snap.id, data: snap.data() }));
    render();
  } catch (error) {
    console.error('Could not load finds:', error);
    items = [];
    render();
    weeksEl.querySelector('.week-empty')?.remove();
    emptyEl.hidden = false;
    emptyEl.textContent = error.code === 'permission-denied'
      ? (isEditor
        ? "Firestore's rules aren't letting this page read the finds yet — update the rules for the \"products\" collection (see the note at the bottom of finds.js)."
        : 'No finds posted yet — check back soon.')
      : "Couldn't load this week's finds — try again in a moment.";
  }
}

// ---- login state ----
logoutBtn?.addEventListener('click', event => {
  event.preventDefault();
  signOut(auth);
});

onAuthStateChanged(auth, user => {
  const allowed = Boolean(user) && (!EDITOR_EMAILS.length || EDITOR_EMAILS.includes(user.email));
  if (loggedInBar) loggedInBar.style.display = user ? 'flex' : 'none';
  if (accountEmail) accountEmail.textContent = user ? user.email : '';
  if (allowed !== isEditor) {
    isEditor = allowed;
    editorBar.classList.toggle('is-on', isEditor);
    main.classList.toggle('is-editor', isEditor);
    render();
  }
});

// ---- add / edit form ----
function resizeImage(file, maxSize) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = e => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        let { width, height } = img;
        const scale = Math.min(1, maxSize / Math.max(width, height));
        width = Math.round(width * scale);
        height = Math.round(height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.74));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// ---- several pictures per find, one of them the cover ----
function renderPhotoGrid() {
  photoGrid.replaceChildren();
  formPhotos.forEach((src, i) => {
    const tile = el('div', 'photo-tile' + (i === formCover ? ' is-cover' : ''));
    const img = el('img');
    img.src = src;
    img.alt = `Picture ${i + 1}`;
    const star = el('button', 'photo-cover', i === formCover ? '★ Cover' : '☆ Make cover');
    star.type = 'button';
    star.addEventListener('click', () => {
      formCover = i;
      renderPhotoGrid();
    });
    const remove = el('button', 'photo-x', '×');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Remove picture ${i + 1}`);
    remove.addEventListener('click', () => {
      formPhotos.splice(i, 1);
      if (formCover >= formPhotos.length) formCover = Math.max(0, formPhotos.length - 1);
      else if (i < formCover) formCover -= 1;
      renderPhotoGrid();
    });
    tile.append(img, star, remove);
    photoGrid.append(tile);
  });
  photoAdd.hidden = formPhotos.length >= MAX_PHOTOS;
}

function openForm(item = null) {
  editingId = item ? item.id : null;
  form.reset();
  errorEl.style.display = 'none';
  formTitle.textContent = item ? 'Edit find' : 'Add a find';
  submitBtn.textContent = item ? 'Save changes' : 'Save find';
  const d = item ? item.data : {};
  fields.name.value = d.name || '';
  fields.category.value = d.category || '';
  fields.price.value = d.price || '';
  fields.link.value = d.link || '';
  fields.caption.value = d.caption || '';
  fields.description.value = d.description || '';
  fields.week.value = d.weekOf || isoDate(mondayOf(new Date()));
  formPhotos = photosOf(d).slice();
  formCover = coverIndex(d);
  renderPhotoGrid();
  overlay.classList.add('is-open');
  fields.name.focus();
}

function closeForm() {
  overlay.classList.remove('is-open');
}

$('addItemBtn').addEventListener('click', () => openForm());
$('itemClose').addEventListener('click', closeForm);
overlay.addEventListener('click', event => {
  if (event.target === overlay) closeForm();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && overlay.classList.contains('is-open')) closeForm();
});

photosInput.addEventListener('change', async () => {
  const files = [...photosInput.files].slice(0, MAX_PHOTOS - formPhotos.length);
  photosInput.value = '';
  errorEl.style.display = 'none';
  for (const file of files) {
    try {
      formPhotos.push(await resizeImage(file, 1000));
    } catch (error) {
      console.error('Could not read that picture:', error);
      errorEl.textContent = "Couldn't read one of those pictures — try a JPG or PNG.";
      errorEl.style.display = 'block';
    }
  }
  renderPhotoGrid();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!auth.currentUser) return;
  errorEl.style.display = 'none';
  const link = fields.link.value.trim();
  if (link && !safeUrl(link)) {
    errorEl.textContent = 'The link needs to start with https://';
    errorEl.style.display = 'block';
    return;
  }
  const record = {
    name: fields.name.value.trim(),
    category: fields.category.value,
    price: fields.price.value.trim(),
    link,
    caption: fields.caption.value.trim(),
    description: fields.description.value.trim(),
    weekOf: fields.week.value || isoDate(mondayOf(new Date())),
    updatedAt: serverTimestamp()
  };
  record.photos = formPhotos;
  record.cover = formPhotos.length ? formCover : 0;
  record.photo = ''; // pictures now live in `photos`
  // Firestore keeps each find under 1 MB, pictures included
  const size = formPhotos.reduce((sum, p) => sum + p.length, 0);
  if (size > 900000) {
    errorEl.textContent = 'Those pictures are too big to save together — remove one or two and try again.';
    errorEl.style.display = 'block';
    return;
  }

  submitBtn.disabled = true;
  try {
    if (editingId) {
      await updateDoc(doc(db, COLLECTION, editingId), record);
    } else {
      await addDoc(collection(db, COLLECTION), {
        ...record,
        uid: auth.currentUser.uid,
        createdAt: serverTimestamp()
      });
    }
    closeForm();
    selectedWeek = 'all';
    await load();
  } catch (error) {
    console.error('Could not save find:', error);
    errorEl.textContent =
      error.code === 'permission-denied'
        ? "Firestore isn't letting this account save finds yet — the database rules need updating."
        : error.message;
    errorEl.style.display = 'block';
  } finally {
    submitBtn.disabled = false;
  }
});

async function removeItem(item) {
  if (!confirm(`Delete "${item.data.name || 'this find'}"? This can't be undone.`)) return;
  try {
    await deleteDoc(doc(db, COLLECTION, item.id));
    await load();
  } catch (error) {
    console.error('Could not delete find:', error);
    alert(error.code === 'permission-denied'
      ? "Firestore isn't letting this account delete finds yet — the database rules need updating."
      : error.message);
  }
}

load();

// Firestore rules needed for saving (Firebase console → Firestore → Rules):
//   match /products/{id} {
//     allow read: if true;
//     allow write: if request.auth != null && request.auth.token.email == "you@example.com";
//   }
