// ---- Cultr: a single find, shown big ----
// find.html?id=<Firestore doc id>. Pictures in a DepthCarousel slideshow
// (cover first), then the name, price, caption and description in a calm,
// formal layout, with the hearts and the shop link.

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js";
import { mountDepthCarousel } from './depth-carousel.js';
import { mountHearts } from './cultr-ratings.js';
import { slideshowOf } from './finds-data.js';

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
const $ = id => document.getElementById(id);

function weekText(iso) {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  return `Found the week of ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
}
function safeUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
}

function show(id, data) {
  document.title = `${data.name || 'Find'} — Cultr`;
  $('itemWeek').textContent = weekText(data.weekOf);
  $('itemName').textContent = data.name || 'Untitled find';
  $('itemPrice').textContent = data.price || '';
  $('itemCaption').textContent = data.caption || '';
  $('itemDescription').textContent = data.description || '';
  $('itemDescription').hidden = !data.description;
  const shop = safeUrl(data.link || '');
  $('itemShop').hidden = !shop;
  if (shop) $('itemShop').href = shop;

  const slides = slideshowOf(data);
  const gallery = $('itemGallery');
  if (slides.length) {
    mountDepthCarousel(gallery, {
      items: slides.map((image, i) => ({ image, alt: `${data.name || 'Find'}, picture ${i + 1}` })),
      cardWidth: 400,
      cardHeight: 500,
      radius: 6,
      depth: 220,
      spread: 90,
      tilt: 22,
      tiltDirection: 'right',
      perspective: 1400,
      visibleCards: 4,
      falloff: 0.2,
      blur: 6,
      autoplay: slides.length > 1,
      loop: true,
      tint: '#ec4899',
      label: `${data.name || 'Find'} pictures`
    });
  } else {
    gallery.classList.add('is-empty');
    gallery.innerHTML = '<span>pictures coming soon</span>';
  }

  mountHearts($('itemRating'), id, data);
  $('item').hidden = false;
  $('itemStatus').hidden = true;
}

const id = new URLSearchParams(location.search).get('id');
if (!id) {
  $('itemStatus').textContent = "We couldn't find that piece.";
} else {
  getDoc(doc(db, 'products', id))
    .then(snap => {
      if (!snap.exists()) {
        $('itemStatus').textContent = "This find isn't here any more.";
        return;
      }
      show(id, snap.data());
    })
    .catch(error => {
      console.error('Could not load find:', error);
      $('itemStatus').textContent = "Couldn't load this find right now — try again in a moment.";
    });
}
