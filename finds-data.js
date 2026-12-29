// Shared helpers for a find's pictures. A find stores `photos` (an array of
// picture data) and `cover` (which one is the cover). Older finds that only
// have a single `photo` still work: it is treated as a one-picture list.

export const MAX_PHOTOS = 6;

export function photosOf(data = {}) {
  if (Array.isArray(data.photos) && data.photos.length) return data.photos.filter(Boolean);
  return data.photo ? [data.photo] : [];
}

export function coverIndex(data = {}) {
  const photos = photosOf(data);
  const i = Number.isInteger(data.cover) ? data.cover : 0;
  return photos.length ? Math.min(Math.max(i, 0), photos.length - 1) : 0;
}

export function coverOf(data = {}) {
  return photosOf(data)[coverIndex(data)] || '';
}

// cover first, then the rest in their saved order (for the slideshow)
export function slideshowOf(data = {}) {
  const photos = photosOf(data);
  const c = coverIndex(data);
  return photos.length ? [photos[c], ...photos.filter((_, i) => i !== c)] : [];
}
