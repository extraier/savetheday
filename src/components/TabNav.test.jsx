import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TabNav } from './TabNav';

describe('TabNav', () => {
  it('renders every couple tab in one scrollable row', () => {
    render(
      <TabNav userRole="owner" currentView="couple-checklist" isPremium={false} onNavigate={() => {}} />,
    );
    const names = [
      '籌備清單',
      'Big Day',
      '預算管理',
      '商戶指南',
      '徵求報價',
      '嘉賓與座位',
      '電子人情',
      '互動相片牆',
      '婚禮設定',
    ];
    for (const name of names) {
      expect(screen.getByRole('tab', { name: new RegExp(name) })).toBeTruthy();
    }
    expect(screen.getAllByRole('tab')).toHaveLength(9);
    const list = screen.getByRole('tablist');
    expect(list.className).toContain('flex-nowrap');
    expect(list.className).toContain('overflow-x-auto');
    // Everything fits in jsdom (zero widths), so no arrows.
    expect(screen.queryByRole('button', { name: /向右|下一組|Scroll right/ })).toBeNull();
  });

  it('shows a right arrow when tabs overflow and scrolls on tap', () => {
    const sw = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(900);
    const cw = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(360);
    const scrollBy = vi.fn();
    HTMLElement.prototype.scrollBy = scrollBy;
    try {
      render(
        <TabNav userRole="owner" currentView="couple-checklist" isPremium={false} onNavigate={() => {}} />,
      );
      const right = screen.getByRole('button', { name: '下一組' });
      expect(screen.queryByRole('button', { name: '上一組' })).toBeNull();
      fireEvent.click(right);
      expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ left: expect.any(Number) }));
      expect(scrollBy.mock.calls[0][0].left).toBeGreaterThan(0);
    } finally {
      sw.mockRestore();
      cw.mockRestore();
      delete HTMLElement.prototype.scrollBy;
    }
  });
});
