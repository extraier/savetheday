import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary';

vi.mock('../lib/firebaseAuth', () => ({
  auth: {},
}));

const reload = vi.hoisted(() => vi.fn());
vi.mock('../lib/staleBuild', async (original) => {
  const real = await original();
  return { ...real, reloadForNewBuild: () => real.reloadForNewBuild(reload) };
});

vi.mock('firebase/auth', () => ({
  signOut: vi.fn(() => Promise.resolve()),
}));

function Boom() {
  throw new Error('ClipboardList is not defined');
}

describe('ErrorBoundary', () => {
  it('offers sign-out as well as reload after a render crash', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('button', { name: '強制 Reload' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '登出' })).toBeTruthy();
  });
});

describe('a tab left open across a deploy', () => {
  const crash = (message) => {
    const Screen = () => { throw new TypeError(message); };
    render(<ErrorBoundary><Screen /></ErrorBoundary>);
  };
  const missing = 'Failed to fetch dynamically imported module: https://demo.test/assets/Old-abc.js';

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    sessionStorage.clear();
    reload.mockClear();
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it.each([
    missing,
    'error loading dynamically imported module: https://demo.test/assets/Old-abc.js',
    'Importing a module script failed.',
  ])('reloads by itself: %s', (message) => {
    crash(message);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status').textContent).toContain('重新載入緊');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the error instead of reloading again and again', () => {
    crash(missing);
    cleanup();
    crash(missing);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('does not reload for other errors or while offline', () => {
    crash('x is not defined');
    cleanup();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    crash(missing);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeTruthy();
  });
});
