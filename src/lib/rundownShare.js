import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import { computeEndHHMM, formatDuration } from './rundownPure';

const call = async (name, data) => (await httpsCallable(functions, name)(data)).data || {};
const list = (value) => (Array.isArray(value) ? value : []);

/** Address the vendor opens; always the public site. */
export const rundownShareUrl = (token, origin = 'https://savetheday.io') =>
  `${origin}/?rundown-share=${encodeURIComponent(token)}`;

// ---- Link holder (no sign-in) ----
export async function viewSharedRundown(token) {
  const d = await call('rundownShareView', { token });
  return { title: d.title || '', date: d.date || '', name: d.name || '', slots: list(d.slots), suggestions: list(d.suggestions) };
}
export const suggestChange = async (token, data) => list((await call('rundownShareSuggest', { token, ...data })).suggestions);

// ---- Couple ----
export async function getRundownShare(who) {
  const d = await call('rundownShareGet', who);
  return { links: list(d.links), suggestions: list(d.suggestions) };
}
export const createShareLink = async (who, { name, showNotes }) => list((await call('rundownShareLink', { ...who, action: 'create', name, showNotes })).links);
export const revokeShareLink = async (who, linkId) => list((await call('rundownShareLink', { ...who, action: 'revoke', linkId })).links);
export async function decideSuggestion(who, { id, approve, force = false }) {
  const d = await call('rundownShareDecide', { ...who, id, approve, force });
  return { conflict: d.conflict === true, suggestions: list(d.suggestions) };
}

/** '10:30–11:00', or just the start when there is no length. */
export const slotTime = (slot) =>
  !slot.startTime ? '' : slot.durationMin ? `${slot.startTime}–${computeEndHHMM(slot.startTime, slot.durationMin)}` : slot.startTime;

const LABELS = { startTime: '開始時間', durationMin: '長度', title: '名稱', location: '地點' };
const show = (key, value) => (key === 'durationMin' ? (value ? formatDuration(value) : '未填') : value || '未填');

/** Rows of { label, from, to } for the before/after view. */
export const changeRows = (s) =>
  ['startTime', 'durationMin', 'title', 'location']
    .filter((key) => s.change?.[key] !== undefined && !(s.entryId === null && !s.change[key]))
    .map((key) => ({ label: LABELS[key], from: s.entryId === null ? null : show(key, s.before?.[key]), to: show(key, s.change[key]) }));
