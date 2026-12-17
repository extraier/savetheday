/**
 * Per-project rundown categories. An entry stores only a category id in
 * `group`, so a rename never touches entries. Saved overrides live in
 * events/{eventId}/rundownMeta/categories as { labels: { id: label } }:
 * one key per category, so two people editing different ones don't
 * overwrite each other.
 */
import { RUNDOWN_GROUP_LABELS, nameKey, type RundownEntry } from './rundownPure';

export type Category = { id: string; label: string; custom: boolean; renamed: boolean };
export type CategoryLabels = Record<string, string>;

export const MAX_CATEGORY_LABEL = 20;
export const MAX_CUSTOM_CATEGORIES = 20;

export function isBuiltInCategory(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(RUNDOWN_GROUP_LABELS, id);
}

export function buildCategories(
  saved: CategoryLabels | null | undefined,
  entries: RundownEntry[] = [],
): Category[] {
  const labels: CategoryLabels = {};
  Object.entries(saved || {}).forEach(([id, l]) => {
    if (typeof l === 'string' && l.trim()) labels[id] = l.trim();
  });
  const out: Category[] = Object.entries(RUNDOWN_GROUP_LABELS).map(([id, label]) => ({
    id,
    label: labels[id] || label,
    custom: false,
    renamed: Boolean(labels[id]) && labels[id] !== label,
  }));
  Object.keys(labels)
    .filter((id) => !isBuiltInCategory(id))
    .sort()
    .forEach((id) => out.push({ id, label: labels[id], custom: true, renamed: false }));
  // Never hide an entry whose category has no saved name.
  const known = new Set(out.map((c) => c.id));
  entries.forEach((e) => {
    if (!e.group || known.has(e.group)) return;
    known.add(e.group);
    out.push({ id: e.group, label: '未命名分類', custom: true, renamed: false });
  });
  return out;
}

/** Sorts after earlier ones, so custom categories keep creation order. */
export function newCategoryId(now = Date.now(), rand = Math.random()): string {
  return `c${now.toString(36)}${Math.floor(rand * 1296).toString(36).padStart(2, '0')}`;
}

/** An error message, or null when the name can be used. */
export function categoryNameProblem(
  label: string,
  categories: Category[],
  id: string | null = null,
): string | null {
  const clean = label.trim();
  if (!clean) return '請輸入分類名';
  if (clean.length > MAX_CATEGORY_LABEL) return `分類名最多 ${MAX_CATEGORY_LABEL} 個字`;
  if (categories.some((c) => c.id !== id && nameKey(c.label) === nameKey(clean))) {
    return '已經有同名分類';
  }
  if (!id && categories.filter((c) => c.custom).length >= MAX_CUSTOM_CATEGORIES) {
    return `最多加 ${MAX_CUSTOM_CATEGORIES} 個自訂分類`;
  }
  return null;
}
