import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { readUiLang, setUiLang, tr, useUiLang } from './uiLang';
import { tabLabel, tabsForRole } from './tabs';

function Probe() {
  const { t } = useUiLang();
  return <p>{t('登出', 'Log out')}</p>;
}

afterEach(() => act(() => setUiLang('zh')));

describe('uiLang store', () => {
  it('tr picks English only when asked and present', () => {
    expect(tr('zh', '登出', 'Log out')).toBe('登出');
    expect(tr('en', '登出', 'Log out')).toBe('Log out');
    expect(tr('en', '登出', '')).toBe('登出');
  });

  it('switching updates mounted components, storage and <html lang>', () => {
    render(<Probe />);
    expect(screen.getByText('登出')).toBeTruthy();
    act(() => setUiLang('en'));
    expect(screen.getByText('Log out')).toBeTruthy();
    expect(readUiLang()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('ignores unknown languages', () => {
    act(() => setUiLang('fr'));
    expect(readUiLang()).toBe('zh');
  });

  it('every tab label has an English name', () => {
    const all = [
      ...tabsForRole('owner'),
      ...tabsForRole('helper', { canScan: true, canViewGuestList: true, canViewBudget: true, canViewChecklist: true, canViewPhotos: true }),
      ...tabsForRole('vendor'),
    ];
    for (const [, label] of all) {
      expect(tabLabel(label, 'en')).not.toMatch(/[\u4e00-\u9fff]/);
      expect(tabLabel(label, 'zh')).toBe(label);
    }
  });
});
