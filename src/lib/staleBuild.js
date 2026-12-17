/**
 * Each deploy replaces the hashed files under /assets. A tab opened
 * before it still asks for the old names and gets a 404 the first time
 * it opens a lazily loaded screen. Reloading gets the new version.
 */
const KEY = 'stale-build-reload-at';
const RETRY_AFTER_MS = 60_000;

// Chrome, Firefox, Safari, and Vite's own stylesheet message.
const MESSAGES = /dynamically imported module|Importing a module script failed|Unable to preload CSS/i;

/**
 * True when a reload is likely to help. Never twice within a minute, so
 * a file that is really missing cannot cause a reload loop.
 */
export function shouldReloadForNewBuild(error, now = Date.now()) {
  if (!MESSAGES.test(String(error?.message || error)) || navigator.onLine === false) return false;
  try {
    return !(now - Number(sessionStorage.getItem(KEY)) < RETRY_AFTER_MS);
  } catch {
    return false; // Without storage a loop could not be stopped.
  }
}

export function reloadForNewBuild(reload = () => window.location.reload()) {
  sessionStorage.setItem(KEY, String(Date.now()));
  reload();
}
