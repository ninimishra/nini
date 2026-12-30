// ---- Cultr: Stories bento grid (articles.html) ----
// Glass bento cards, one per story. Logged in, you can add, edit and delete
// stories: cover picture, tag, title, subtitle and the article itself.
// Stories live in the Firestore "stories" collection; each opens story.html?id=…

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";
import {
  getFirestore, collection, getDocs, addDoc, updateDoc, deleteDoc, setDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js";
import { mountGlass } from './glass.js';
import { mountDomeGallery } from './dome-gallery.js';

const firebaseConfig = {
  apiKey: "AIzaSyDk2Fg3iuYJ-j4a07n2jS1UeUy1FjfaVgk",
  authDomain: "nini-c040c.firebaseapp.com",
  projectId: "nini-c040c",
  storageBucket: "nini-c040c.firebasestorage.app",
  messagingSenderId: "496460943549",
  appId: "1:496460943549:web:67d169ef2395e6b3f0a7d4",
  measurementId: "G-LH3L0P142P"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// leave empty so any logged-in account can edit, or list your email(s)
const EDITOR_EMAILS = [];
const MIN_TILES = 5;              // the grid always shows at least one full bento pattern

const $ = id => document.getElementById(id);
const grid = $('bento');
const form = $('storyForm');
const modal = $('storyModal');
const statusEl = $('storyStatus');
let stories = [];
let editing = null;
let canEdit = false;
let glasses = [];
let pendingCover = null;           // data URL chosen in the form
let pendingDoc = null;             // { html, images: [dataURL], words } from an uploaded .docx
const MAMMOTH = 'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js';

export const readTime = body => Math.max(1, Math.round((body || '').trim().split(/\s+/).filter(Boolean).length / 220));
const wordsOf = html => { const d = document.createElement('div'); d.innerHTML = html || ''; return d.textContent; };
const storyText = story => story.bodyHtml ? wordsOf(story.bodyHtml) : (story.body || '');

// ---- load + render ----
async function load() {
  try {
    const snap = await getDocs(collection(db, 'stories'));
    stories = [];
    snap.forEach(d => stories.push({ id: d.id, ...d.data() }));
    stories.sort((a, b) =>
      (b.featured === true) - (a.featured === true) ||
      (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    statusEl.textContent = '';
  } catch (e) {
    console.error(e);
    statusEl.textContent = e.code === 'permission-denied'
      ? 'Stories can\'t load yet: the database rules need a "stories" entry.'
      : 'Stories can\'t load right now.';
  }
  render();
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function render() {
  glasses.forEach(g => g.destroy());
  glasses = [];
  grid.replaceChildren();
  const count = Math.max(MIN_TILES, Math.ceil((stories.length + (canEdit ? 1 : 0)) / 5) * 5);
  for (let i = 0; i < count; i++) {
    const story = stories[i];
    let card;
    if (story) card = storyCard(story);
    else if (canEdit && i === stories.length) card = addCard();
    else card = el('div', 'bento-card is-blank');
    grid.append(card);
    glasses.push(mountGlass(card, { roundness: 0.14, refraction: 0.14, bevel: 0.14, shine: 0.85, shade: 0.25, tint: '#ffffff', tintOpacity: 0.08, press: false }));
  }
}

function storyCard(story) {
  const card = el('a', 'bento-card');
  card.href = `story.html?id=${encodeURIComponent(story.id)}`;
  if (story.cover) {
    const img = el('img', 'bento-cover');
    img.src = story.cover;
    img.alt = '';
    img.loading = 'lazy';
    card.append(img);
    card.classList.add('has-cover');
  }
  const body = el('div', 'bento-body');
  const meta = el('div', 'bento-meta');
  if (story.tag) meta.append(el('span', 'bento-tag', story.tag));
  if (storyText(story).trim()) meta.append(el('span', 'bento-time', `${readTime(storyText(story))} min read`));
  body.append(meta, el('h3', 'bento-title', story.title || 'Untitled'));
  if (story.subtitle) body.append(el('p', 'bento-sub', story.subtitle));
  body.append(el('span', 'bento-cta', 'Read the story →'));
  card.append(body);

  if (canEdit) {
    const tools = el('div', 'bento-tools');
    const edit = el('button', '', 'Edit');
    edit.type = 'button';
    edit.addEventListener('click', e => { e.preventDefault(); openForm(story); });
    const del = el('button', '', 'Delete');
    del.type = 'button';
    del.addEventListener('click', async e => {
      e.preventDefault();
      if (!confirm(`Delete "${story.title || 'this story'}"? This can't be undone.`)) return;
      await clearImages(story.id);
      await deleteDoc(doc(db, 'stories', story.id));
      load();
    });
    tools.append(edit, del);
    card.append(tools);
  }
  return card;
}

function addCard() {
  const card = el('button', 'bento-card is-add');
  card.type = 'button';
  card.append(el('span', 'bento-plus', '+'), el('span', 'bento-add-label', 'New story'));
  card.addEventListener('click', () => openForm(null));
  return card;
}

// ---- form ----
function openForm(story) {
  editing = story;
  form.reset();
  pendingCover = story?.cover || null;
  pendingDoc = null;
  $('fileInfo').textContent = story?.bodyHtml ? 'This story already has an article file. Upload a new one to replace it.' : '';
  $('storyTag').value = story?.tag || '';
  $('storyTitle').value = story?.title || '';
  $('storySub').value = story?.subtitle || '';
  $('storyBody').value = story?.body || '';
  $('storyFeatured').checked = story?.featured === true;
  $('formHeading').textContent = story ? 'Edit story' : 'New story';
  $('formError').textContent = '';
  showCover();
  modal.hidden = false;
  $('storyTitle').focus();
}
function closeForm() { modal.hidden = true; editing = null; }

function showCover() {
  const box = $('coverPreview');
  box.replaceChildren();
  if (pendingCover) {
    const img = el('img');
    img.src = pendingCover;
    img.alt = 'Cover preview';
    box.append(img);
  } else box.append(el('span', '', 'No cover yet'));
}

function resizeImage(file, max) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

$('storyCover').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  pendingCover = await resizeImage(file, 1400);
  showCover();
});
$('removeCover').addEventListener('click', () => { pendingCover = null; showCover(); });

// ---- article upload: a Word file (.docx) with text and pictures ----
function loadMammoth() {
  if (window.mammoth) return Promise.resolve(window.mammoth);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = MAMMOTH;
    script.onload = () => resolve(window.mammoth);
    script.onerror = () => reject(new Error('converter failed to load'));
    document.head.append(script);
  });
}
const shrink = (src, max) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => {
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    resolve(canvas.toDataURL('image/jpeg', 0.78));
  };
  img.onerror = reject;
  img.src = src;
});

$('storyFile').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  const info = $('fileInfo');
  info.textContent = 'Reading your file…';
  try {
    const mammoth = await loadMammoth();
    const images = [];
    const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, {
      convertImage: mammoth.images.imgElement(async image => {
        const b64 = await image.read('base64');
        images.push(await shrink(`data:${image.contentType};base64,${b64}`, 1400));
        return { src: `cultr-img:${images.length - 1}` };
      })
    });
    const html = result.value;
    const words = wordsOf(html).trim().split(/\s+/).filter(Boolean).length;
    pendingDoc = { html, images };
    if (!pendingCover && images[0]) { pendingCover = await shrink(images[0], 1400); showCover(); }
    // fill the title from the first heading if it's empty
    if (!$('storyTitle').value.trim()) {
      const d = document.createElement('div');
      d.innerHTML = html;
      const h = d.querySelector('h1, h2');
      if (h) $('storyTitle').value = h.textContent.trim().slice(0, 120);
    }
    info.textContent = `✓ ${file.name}: ${words} words, ${images.length} picture${images.length === 1 ? '' : 's'}`;
  } catch (err) {
    console.error(err);
    pendingDoc = null;
    info.textContent = 'Couldn\'t read that file. Save it as a Word document (.docx) and try again.';
  }
});

async function clearImages(id) {
  const snap = await getDocs(collection(db, 'stories', id, 'images'));
  const jobs = [];
  snap.forEach(d => jobs.push(deleteDoc(doc(db, 'stories', id, 'images', d.id))));
  await Promise.all(jobs);
}
$('cancelStory').addEventListener('click', closeForm);
modal.addEventListener('click', e => { if (e.target === modal) closeForm(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) closeForm(); });

form.addEventListener('submit', async e => {
  e.preventDefault();
  const record = {
    title: $('storyTitle').value.trim(),
    subtitle: $('storySub').value.trim(),
    tag: $('storyTag').value,
    body: $('storyBody').value.trim(),
    featured: $('storyFeatured').checked,
    cover: pendingCover || ''
  };
  if (pendingDoc) {
    record.bodyHtml = pendingDoc.html;
    record.imageCount = pendingDoc.images.length;
    if (pendingDoc.html.length > 900000) {
      $('formError').textContent = 'That article is too long to save in one go.';
      return;
    }
  }
  if (JSON.stringify(record).length > 950000) {
    $('formError').textContent = 'That cover picture is too big. Try a smaller one.';
    return;
  }
  const save = $('saveStory');
  save.disabled = true;
  save.textContent = 'Saving…';
  try {
    let id;
    if (editing) {
      id = editing.id;
      await updateDoc(doc(db, 'stories', id), { ...record, updatedAt: serverTimestamp() });
    } else {
      id = (await addDoc(collection(db, 'stories'), { ...record, createdAt: serverTimestamp() })).id;
    }
    // each picture from the article is its own small entry (keeps under Firebase's size limit)
    if (pendingDoc) {
      if (editing) await clearImages(id);
      save.textContent = 'Saving pictures…';
      for (let i = 0; i < pendingDoc.images.length; i++) {
        await setDoc(doc(db, 'stories', id, 'images', String(i)), { data: pendingDoc.images[i], index: i });
      }
    }
    closeForm();
    load();
  } catch (err) {
    console.error(err);
    $('formError').textContent = err.code === 'permission-denied'
      ? 'Saving was blocked: the database rules need a "stories" entry.'
      : 'Couldn\'t save. Try again.';
  } finally {
    save.disabled = false;
    save.textContent = 'Save story';
  }
});

// ---- dome gallery around the Stories title ----
const dome = mountDomeGallery($('domeWrap'), {
  images: [], fit: 0.65, minRadius: 750, maxVerticalRotationDeg: 13, grayscale: false, overlayBlurColor: '#ffffff'
});
let domePics = [];
async function loadDome() {
  try {
    const snap = await getDocs(collection(db, 'domeImages'));
    domePics = [];
    snap.forEach(d => domePics.push({ id: d.id, ...d.data() }));
    domePics.sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
  } catch (e) { console.error(e); }
  dome.setImages(domePics.filter(p => p.data).map(p => ({ src: p.data, alt: '' })));
  renderDomeThumbs();
}
function renderDomeThumbs() {
  const box = $('domeThumbs');
  box.replaceChildren();
  domePics.filter(p => p.data).forEach(p => {
    const t = el('div', 'dome-thumb');
    const img = el('img');
    img.src = p.data;
    img.alt = '';
    const x = el('button', '', '×');
    x.type = 'button';
    x.title = 'Remove';
    x.addEventListener('click', async () => {
      if (!confirm('Remove this picture from the dome?')) return;
      await deleteDoc(doc(db, 'domeImages', p.id));
      loadDome();
    });
    t.append(img, x);
    box.append(t);
  });
  const n = domePics.filter(p => p.data).length;
  $('domeStatus').textContent = n ? `${n} picture${n === 1 ? '' : 's'}` : 'No pictures yet, so the dome shows empty tiles.';
}
// no limit: pick as many as you like, or drag them onto the box; each one is
// saved on its own, so one bad file doesn't stop the rest
async function uploadDome(files) {
  files = files.filter(f => f.type.startsWith('image/'));
  if (!files.length) return;
  const status = $('domeStatus');
  let added = 0, failed = 0, blocked = false;
  for (let i = 0; i < files.length; i++) {
    status.textContent = `Uploading ${i + 1} of ${files.length}…`;
    try {
      const data = await resizeImage(files[i], 900);
      await addDoc(collection(db, 'domeImages'), { data, createdAt: serverTimestamp() });
      added++;
    } catch (err) {
      console.error(files[i].name, err);
      failed++;
      if (err.code === 'permission-denied') { blocked = true; break; }
    }
  }
  await loadDome();
  if (blocked) status.textContent = 'Blocked: the database rules need a "domeImages" entry.';
  else if (failed) status.textContent = `Added ${added}. ${failed} couldn't be read (try saving them as JPG or PNG).`;
}
$('domeFiles').addEventListener('change', e => {
  const files = [...e.target.files];
  e.target.value = '';
  uploadDome(files);
});
const domeBox = $('domeEditor');
domeBox.addEventListener('dragover', e => { e.preventDefault(); domeBox.classList.add('is-drop'); });
domeBox.addEventListener('dragleave', () => domeBox.classList.remove('is-drop'));
domeBox.addEventListener('drop', e => {
  e.preventDefault();
  domeBox.classList.remove('is-drop');
  uploadDome([...e.dataTransfer.files]);
});
loadDome();

onAuthStateChanged(auth, user => {
  canEdit = !!user && (!EDITOR_EMAILS.length || EDITOR_EMAILS.includes(user.email));
  $('domeEditor').hidden = !canEdit;
  render();
});
load();
