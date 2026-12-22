import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

// A ReferenceError inside a render (e.g. `tx` used in a helper outside
// the component that calls useUiLang) crashes the whole screen into the
// error boundary. oxlint's no-undef finds these without running the UI.
const WATCHED = ['tx', 'lang', 'vendor', 'HELPER_WRITABLE_TABLE_CATEGORIES', 'httpsCallable', 'getFunctions'];

describe('no undefined app names in src', () => {
  it('does not reference tx/lang or known helpers outside their scope', () => {
    const root = path.resolve(__dirname, '../..');
    let out = '';
    try {
      out = execFileSync(path.join(root, 'node_modules/.bin/oxlint'), ['-A', 'all', '-D', 'no-undef', '--format', 'unix', 'src'], { cwd: root, encoding: 'utf8' });
    } catch (err) {
      out = String(err.stdout || '');
    }
    const hits = out
      .split('\n')
      .filter((line) => !/\.test\.[jt]sx?:/.test(line))
      .filter((line) => WATCHED.some((name) => line.includes(`'${name}' is not defined`)));
    expect(hits).toEqual([]);
  }, 60_000);
});
