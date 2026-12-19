import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SupplyBulkTools } from './SupplyBulkTools';
import { SUPPLY_TEMPLATE_ZONES, buildSupplyTemplate } from '../../lib/supplyTemplate';
import { freshSupplies, parseSupplyTable, zoneName } from '../../lib/supplyImport';

afterEach(() => cleanup());

describe('supply template', () => {
  it('has five zones with no duplicate item inside a zone', () => {
    expect(SUPPLY_TEMPLATE_ZONES.map((z) => z.label)).toEqual(['女家', '男家', '證婚場地', '婚宴場地', '婚宴後']);
    for (const zone of SUPPLY_TEMPLATE_ZONES) {
      const labels = zone.items.map((i) => i.label);
      expect(new Set(labels).size).toBe(labels.length);
      expect(labels.some((l) => l.startsWith('- ') || l.includes('報置'))).toBe(false);
    }
  });

  it('builds items for the chosen zones only, zone as category', () => {
    const items = buildSupplyTemplate(['after']);
    expect(items.length).toBe(SUPPLY_TEMPLATE_ZONES.find((z) => z.id === 'after').items.length);
    expect(items.every((i) => i.category === '婚宴後')).toBe(true);
  });
});

describe('parseSupplyTable', () => {
  it('reads a table with headings', () => {
    const { drafts, errors } = parseSupplyTable('物品\t數量\t分類\t負責人\t放喺邊\n回禮福袋\t120 個\t婚宴場地\t阿明\t紅色篋\n\t2\n');
    expect(drafts).toEqual([
      { label: '回禮福袋', qty: '120 個', category: '婚宴場地', assignedToName: '阿明', location: '紅色篋', notes: '' },
    ]);
    expect(errors).toEqual([{ line: 3, reason: '冇物品名稱' }]);
  });

  it('reads rows without headings in the default order', () => {
    expect(parseSupplyTable('門聯,2,女家').drafts[0]).toMatchObject({ label: '門聯', qty: '2', category: '女家' });
  });

  it('reads zones laid out side by side', () => {
    const csv = [
      '女家,,,,,教堂 / 婚姻登記處 / 證婚場地,,,',
      '物品,狀態,負責人,用後處理,,物品,狀態,負責人,用後處理',
      '紅色拖鞋,,阿美,,,戒指枕,,,',
      '門聯,,,,,,,,',
    ].join('\n');
    const { drafts } = parseSupplyTable(csv);
    expect(drafts.map((d) => [d.category, d.label, d.assignedToName])).toEqual([
      ['女家', '紅色拖鞋', '阿美'], ['女家', '門聯', ''], ['證婚場地', '戒指枕', ''],
    ]);
  });

  it('names zones after the template where it can', () => {
    expect(zoneName('婚宴後回家 / 酒店')).toBe('婚宴後');
    expect(zoneName('教堂 / 婚姻登記處 / 證婚場地')).toBe('證婚場地');
    expect(zoneName('新郎車')).toBe('新郎車');
  });

  it('skips items already listed and repeats within the import', () => {
    const drafts = [{ label: '門聯', category: '女家' }, { label: '門 聯', category: '女家' }, { label: '門聯', category: '男家' }];
    expect(freshSupplies(drafts, [{ label: '門聯', category: '男家' }])).toEqual([{ label: '門聯', category: '女家' }]);
  });
});

describe('<SupplyBulkTools>', () => {
  it('adds the template in one go, skipping what is there, and can undo it', async () => {
    const onAddMany = vi.fn().mockResolvedValue();
    const onRemoveMany = vi.fn().mockResolvedValue();
    const existing = [{ id: 'old', label: '卸妝用品', category: '婚宴後' }];
    render(<SupplyBulkTools items={existing} onAddMany={onAddMany} onRemoveMany={onRemoveMany} />);
    fireEvent.click(screen.getByRole('button', { name: /套用物資範本/ }));
    for (const z of SUPPLY_TEMPLATE_ZONES.filter((z) => z.id !== 'after')) {
      fireEvent.click(screen.getByLabelText(`${z.label}（${z.items.length} 項）`));
    }
    const afterCount = SUPPLY_TEMPLATE_ZONES.find((z) => z.id === 'after').items.length;
    expect(screen.getByText('1 項已經喺清單入面，會略過。')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `加入 ${afterCount - 1} 項` }));
    await waitFor(() => expect(onAddMany).toHaveBeenCalledTimes(1));
    const rows = onAddMany.mock.calls[0][0];
    expect(rows).toHaveLength(afterCount - 1);
    expect(rows.every((r) => r.category === '婚宴後' && r.checked === false && r.id.startsWith('rs-'))).toBe(true);
    expect(await screen.findByText(`已加入 ${afterCount - 1} 項物資，每項都可以再改。`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '復原' }));
    await waitFor(() => expect(onRemoveMany).toHaveBeenCalledWith(rows.map((r) => r.id)));
    expect(onRemoveMany.mock.calls[0][0]).not.toContain('old');
  });

  it('previews pasted rows and says so when saving fails', async () => {
    const onAddMany = vi.fn().mockRejectedValue(new Error('offline'));
    render(<SupplyBulkTools items={[]} onAddMany={onAddMany} onRemoveMany={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /匯入 Excel／貼上/ }));
    fireEvent.change(screen.getByLabelText('貼上物資表'), { target: { value: '物品\t數量\n簽名筆\t3 支' } });
    expect(screen.getByText('簽名筆 × 3 支')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '加入 1 項' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('未能加入');
  });
});
