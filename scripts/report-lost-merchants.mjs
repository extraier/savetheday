#!/usr/bin/env node
/**
 * Read-only report: 大日流程 entries that may have lost their assigned
 * merchant to the edit bug fixed in PR #45 (live 17 Dec 2026).
 *
 * Until then, saving any edit to an entry cleared its merchant. The old
 * value was not kept, so this can only point at candidates:
 *
 *   strong   — no merchant now, but a merchant once commented on it
 *   possible — no merchant, edited before the fix, and another entry in
 *              the same project has (or had) a merchant
 *
 * It never writes to Firestore. The report holds customers' wedding
 * details, so it goes to a private local file and the terminal shows
 * counts only. Do not run this in GitHub Actions: this repository, and
 * so its logs, are public.
 *
 *   gcloud auth application-default login
 *   node scripts/report-lost-merchants.mjs --project savetheday-2377a --read-only
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const PRODUCTION_PROJECT_ID = 'savetheday-2377a';
/** PR #45 reached production; edits after this keep the merchant. */
export const FIX_LIVE_AT = Date.parse('2026-12-17T01:50:00Z');
/** Saving a new entry stamps both times within moments of each other. */
const EDIT_GAP_MS = 5000;

export function refusalReason(argv, env = process.env) {
  if (env.CI || env.GITHUB_ACTIONS) return 'Refusing to run in CI: the logs are public.';
  if (!argv.includes('--read-only')) return 'Pass --read-only. This script never writes.';
  if (argv[argv.indexOf('--project') + 1] !== PRODUCTION_PROJECT_ID) {
    return `Pass --project ${PRODUCTION_PROJECT_ID}.`;
  }
  return null;
}

export function millis(v) {
  if (typeof v === 'number') return v;
  if (v && typeof v.toMillis === 'function') return v.toMillis();
  return null;
}

const hasMerchant = (e) => Boolean(e.assignedVendorUid || e.assignedVendorName);

/**
 * @param entries [{ id, ...data }] of ONE project
 * @param merchantComments Map entryId → merchant names seen in its comments
 */
export function findCandidates(entries, merchantComments = new Map()) {
  const projectUsesMerchants =
    entries.some(hasMerchant) || entries.some((e) => merchantComments.has(e.id));
  const out = [];
  for (const e of entries) {
    if (hasMerchant(e)) continue;
    const seen = merchantComments.get(e.id);
    if (seen) {
      out.push({ entry: e, level: 'strong', merchants: seen });
      continue;
    }
    if (!projectUsesMerchants) continue;
    const created = millis(e.createdAt);
    const updated = millis(e.updatedAt);
    if (updated === null || updated >= FIX_LIVE_AT) continue;
    // No creation time: can't tell an edit from the first save.
    if (created === null || updated - created < EDIT_GAP_MS) continue;
    out.push({ entry: e, level: 'possible', merchants: [] });
  }
  return out.sort(
    (a, b) =>
      (a.level === b.level ? 0 : a.level === 'strong' ? -1 : 1) ||
      String(a.entry.startTime || '').localeCompare(String(b.entry.startTime || '')),
  );
}

const hkt = (ms) =>
  ms === null ? '' : new Date(ms).toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false });
const cell = (v) => {
  let s = String(v ?? '');
  // Stop a spreadsheet from running a title that looks like a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export function toCsv(projects) {
  const rows = [['可能性', '婚禮', '日期', '時間', '流程', '曾留言商戶', '同一婚禮用過嘅商戶', '最後修改 (HKT)']];
  for (const p of projects) {
    const used = [...new Set(p.entries.filter(hasMerchant).map((e) => e.assignedVendorName || '（有帳號）'))];
    for (const c of p.candidates) {
      rows.push([
        c.level === 'strong' ? '高' : '要核對',
        p.name,
        p.date,
        c.entry.startTime || '',
        c.entry.title || '',
        c.merchants.join('、'),
        used.join('、'),
        hkt(millis(c.entry.updatedAt)),
      ]);
    }
  }
  return `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

async function main() {
  const refusal = refusalReason(process.argv.slice(2));
  if (refusal) {
    console.error(refusal);
    process.exit(1);
  }
  const { initializeApp, applicationDefault } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  initializeApp({ credential: applicationDefault(), projectId: PRODUCTION_PROJECT_ID });
  const db = getFirestore();

  // artifacts/{app}/users/{owner}/events/{event}/rundown/{entry}. The
  // same collection name under vendorViews holds copies; skip those.
  const snap = await db.collectionGroup('rundown').get();
  const byEvent = new Map();
  for (const d of snap.docs) {
    const parts = d.ref.path.split('/');
    if (parts.length !== 8 || parts[4] !== 'events') continue;
    const key = parts.slice(0, 6).join('/');
    if (!byEvent.has(key)) byEvent.set(key, []);
    byEvent.get(key).push({ ref: d.ref, data: { id: d.id, ...d.data() } });
  }

  const projects = [];
  for (const [key, docs] of byEvent) {
    const entries = docs.map((d) => d.data);
    const comments = new Map();
    for (const { ref, data } of docs) {
      if (hasMerchant(data)) continue;
      const c = await ref.collection('comments').where('authorRole', '==', 'vendor').get();
      if (c.empty) continue;
      comments.set(data.id, [
        ...new Set(c.docs.map((x) => x.data().authorName || x.data().authorDisplayName || '商戶')),
      ]);
    }
    const candidates = findCandidates(entries, comments);
    if (candidates.length === 0) continue;
    const event = (await db.doc(key).get()).data() || {};
    projects.push({ name: event.name || key.split('/')[5], date: event.date || '', entries, candidates });
  }

  const dir = path.join(homedir(), 'savetheday-reports');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `lost-merchants-${Date.now()}.csv`);
  writeFileSync(file, toCsv(projects), { mode: 0o600 });
  const n = (level) =>
    projects.reduce((sum, p) => sum + p.candidates.filter((c) => c.level === level).length, 0);
  console.log(`檢查咗 ${byEvent.size} 個婚禮、${[...byEvent.values()].flat().length} 項流程。`);
  console.log(`高可能性：${n('strong')} 項；要核對：${n('possible')} 項（涉及 ${projects.length} 個婚禮）。`);
  console.log(`報告：${file}`);
  console.log('冇改過任何資料。');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
