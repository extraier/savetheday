import { useSyncExternalStore } from 'react';

const KEY = 'savetheday.uiLang';

export function readUiLang() {
  try {
    const value = localStorage.getItem(KEY);
    if (value === 'en' || value === 'zh') return value;
  } catch {
    /* private mode */
  }
  return 'zh';
}

export function writeUiLang(lang) {
  if (lang !== 'en' && lang !== 'zh') return;
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* private mode */
  }
}

// ---- Live language store -------------------------------------------------
// Any component can follow the chosen language with useUiLang(); switching
// in one place (user menu, login screen) updates every subscriber at once.
// Guest-facing pages stay Traditional Chinese and do not use this.

const listeners = new Set();
let current = null;

function getLang() {
  if (current === null) current = readUiLang();
  return current;
}

export function setUiLang(lang) {
  if (lang !== 'en' && lang !== 'zh') return;
  writeUiLang(lang);
  current = lang;
  try {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-Hant-HK';
  } catch {
    /* no document (tests/SSR) */
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Pick the string for a language: tr('zh', '登出', 'Log out') → '登出'. */
export function tr(lang, zh, en) {
  return lang === 'en' && en ? en : zh;
}

/**
 * const { lang, setLang, t } = useUiLang();
 * t('我的資料', 'My profile')
 */
export function useUiLang() {
  const lang = useSyncExternalStore(subscribe, getLang, () => 'zh');
  return { lang, setLang: setUiLang, t: (zh, en) => tr(lang, zh, en) };
}
