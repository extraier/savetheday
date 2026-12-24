// One-shot migration: rewrite stored `https://storage.googleapis.com/<bucket>/<path>`
// links to the Firebase download form that goes through storage.rules, so the
// bucket-wide allUsers objectViewer grant can be removed.
//
// Walks every Firestore collection and subcollection. Only links into the
// rules-public folders (invitation-templates/, vendors/*/portfolio/) are
// rewritten. Links to any other folder are counted as "would break" so they
// can be fixed before the grant goes. Output lists collection paths with ids
// replaced by *, and counts only: no document data or URLs are printed.
//
// Run (dry run is the default; nothing is written):
//   GOOGLE_APPLICATION_CREDENTIALS=/path/to/sa.json node scripts/migrate-public-storage-urls.mjs
// Then write the changes:
//   GOOGLE_APPLICATION_CREDENTIALS=/path/to/sa.json node scripts/migrate-public-storage-urls.mjs --apply

import admin from '../functions/node_modules/firebase-admin/lib/index.js';

const PROJECT = process.env.PROJECT || 'savetheday-2377a';
const BUCKETS = [`${PROJECT}.firebasestorage.app`, `${PROJECT}.appspot.com`];
const apply = process.argv.includes('--apply');

function isRulesPublicPath(p) {
  if (p.startsWith('invitation-templates/')) return !p.slice(21).includes('/');
  return /^vendors\/[^/]+\/portfolio\/[^/]+$/.test(p);
}

// Same logic as functions/src/storagePublicUrl.pure.ts (tested there).
function rewrite(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.hostname !== 'storage.googleapis.com') return null;
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2 || !BUCKETS.includes(parts[0])) return null;
  const objectPath = parts.slice(1).map((s) => decodeURIComponent(s)).join('/');
  if (!isRulesPublicPath(objectPath)) return { broken: true, folder: objectPath.split('/')[0] };
  return { url: `https://firebasestorage.googleapis.com/v0/b/${parts[0]}/o/${encodeURIComponent(objectPath)}?alt=media` };
}

const stats = { docs: 0, docsChanged: 0, linksRewritten: 0, byPath: {}, broken: {} };

function walk(v, onChange) {
  if (typeof v === 'string') {
    const r = rewrite(v);
    if (!r) return v;
    if (r.broken) { onChange(null, r.folder); return v; }
    onChange(r.url); return r.url;
  }
  if (Array.isArray(v)) return v.map((x) => walk(x, onChange));
  if (v && typeof v === 'object' && v.constructor === Object) {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = walk(x, onChange);
    return out;
  }
  return v;
}

function pattern(ref) {
  return ref.path.split('/').map((s, i) => (i % 2 ? '*' : s)).join('/');
}

async function scanCollection(col, db) {
  const docs = await col.listDocuments();
  for (const ref of docs) {
    const snap = await ref.get();
    if (snap.exists) {
      stats.docs++;
      const data = snap.data();
      const changed = {};
      for (const [field, value] of Object.entries(data)) {
        let n = 0;
        const next = walk(value, (url, brokenFolder) => {
          if (url) n++;
          else {
            const key = `${pattern(ref)} → ${brokenFolder}/`;
            stats.broken[key] = (stats.broken[key] || 0) + 1;
          }
        });
        if (n) { changed[field] = next; stats.linksRewritten += n; }
      }
      if (Object.keys(changed).length) {
        stats.docsChanged++;
        const key = pattern(ref);
        stats.byPath[key] = (stats.byPath[key] || 0) + 1;
        if (apply) await ref.update(changed);
      }
    }
    for (const sub of await ref.listCollections()) await scanCollection(sub, db);
  }
}

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error('Set GOOGLE_APPLICATION_CREDENTIALS to the service account JSON.');
  process.exit(1);
}
admin.initializeApp({ projectId: PROJECT });
const db = admin.firestore();
for (const col of await db.listCollections()) await scanCollection(col, db);

console.log(apply ? 'APPLIED' : 'DRY RUN (nothing written; add --apply to write)');
console.log(`docs scanned: ${stats.docs}`);
console.log(`docs to change: ${stats.docsChanged}, links rewritten: ${stats.linksRewritten}`);
for (const [k, n] of Object.entries(stats.byPath).sort()) console.log(`  ${k}: ${n} docs`);
const broken = Object.entries(stats.broken);
console.log(`links outside public folders (would break when the bucket grant is removed): ${broken.reduce((a, [, n]) => a + n, 0)}`);
for (const [k, n] of broken.sort()) console.log(`  ${k}: ${n}`);
