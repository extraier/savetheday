// Helpers for 物資分配: search, zone pills, rundown links and item photos.

const clean = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, '');

/**
 * True when the item's name, quantity, notes, place (邊個篋), category
 * or any person on it contains the query. Spaces are ignored, so
 * 「紅 色」 still finds 「紅色睡衣」.
 */
export function supplyMatches(item, query, categoryLabels = {}) {
  const q = clean(query);
  if (!q) return true;
  const people = [
    item.assignedToName,
    item.assignedVendorName,
    ...(item.assignedHelpers || []).map((h) => h?.name),
  ];
  const cat = item.category || 'other';
  return [item.label, item.qty, item.notes, item.location, categoryLabels[cat] || cat, ...people]
    .some((field) => clean(field).includes(q));
}

/**
 * Categories used by items that are not one of the built-in ones, such
 * as the zones 女家 / 男家 / 婚宴場地, in the order they first appear.
 */
export function customSupplyCategories(items, builtIn) {
  const seen = [];
  for (const item of items || []) {
    const cat = item.category || 'other';
    if (!(cat in builtIn) && !seen.includes(cat)) seen.push(cat);
  }
  return seen;
}

/** 「14:00 敬茶」 for a rundown entry, or just the title when it has no time. */
export function rundownSlotLabel(entry) {
  if (!entry) return '';
  return [entry.startTime, entry.title].filter(Boolean).join(' ');
}

/** Rundown entries in time order for the link picker. */
export function rundownSlotOptions(entries) {
  return [...(entries || [])]
    .filter((e) => e && e.id && (e.title || e.startTime))
    .sort((a, b) => String(a.startTime || '99:99').localeCompare(String(b.startTime || '99:99')));
}

// Item photos are stored on the item as a small JPEG, so whoever can
// read the item (couple, co-owner, helpers with 籌備清單) can see the
// photo with no extra storage permissions.
export const SUPPLY_PHOTO_MAX_SIDE = 480;
export const SUPPLY_PHOTO_MAX_CHARS = 140_000;

/** Width and height that fit `max` on the long side, never enlarging. */
export function fitWithin(width, height, max = SUPPLY_PHOTO_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Shrink a picked image to a JPEG data URL small enough to keep on the
 * item. Throws when the file is not an image or cannot be shrunk.
 */
export async function shrinkSupplyPhoto(file) {
  if (!file || !String(file.type).startsWith('image/')) throw new Error('not-an-image');
  const bitmap = await createImageBitmap(file);
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  for (const quality of [0.8, 0.65, 0.5, 0.35]) {
    const url = canvas.toDataURL('image/jpeg', quality);
    if (url.length <= SUPPLY_PHOTO_MAX_CHARS) return url;
  }
  throw new Error('too-large');
}
