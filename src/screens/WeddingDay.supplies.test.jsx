import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { setUiLang } from '../lib/uiLang';
import { WeddingDay } from './WeddingDay';
import { customSupplyCategories, fitWithin, supplyMatches } from '../lib/supplyItems';

afterEach(() => {
  cleanup();
  act(() => setUiLang('zh'));
});

const PHOTO = 'data:image/jpeg;base64,AAAA';
const rundown = [
  { id: 'r2', startTime: '18:30', title: '入席' },
  { id: 'r1', startTime: '10:00', title: '敬茶' },
];
const resources = [
  { id: 's1', label: '紅色拖鞋', category: '女家', location: '紅色行李篋', assignedToName: '阿美', photo: PHOTO, rundownId: 'r1', createdAt: 1 },
  { id: 's2', label: '簽名筆', category: '婚宴場地', qty: '3 支', createdAt: 2 },
  { id: 's3', label: '回禮福袋', category: 'favours', assignedHelpers: [{ id: 'h1', name: '阿強' }], createdAt: 3 },
];

function show(extra = {}) {
  const props = {
    rundown, resources, teaCeremony: [], playlist: [],
    onUpsertRundown: vi.fn(), onDeleteRundown: vi.fn(), onReorderRundown: vi.fn(), onSetRundownPositions: vi.fn(),
    onUpsertResource: vi.fn(), onDeleteResource: vi.fn(), onToggleResource: vi.fn(), onReorderResource: vi.fn(),
    onSetResourcePositions: vi.fn(), onUpsertTeaCeremony: vi.fn(), onDeleteTeaCeremony: vi.fn(),
    onSetTeaCeremonyOrders: vi.fn(), onUpsertPlaylist: vi.fn(), onDeletePlaylist: vi.fn(),
    onReorderPlaylist: vi.fn(), onSetPlaylistPositions: vi.fn(),
    currentUser: { uid: 'u-owner' }, helpers: [], showToast: vi.fn(), ownerNames: {}, vendors: [],
    ownerUid: 'owner-1', eventId: 'e-1', rundownCommentPathFor: () => null, resourceCommentPathFor: () => null,
    ...extra,
  };
  render(<WeddingDay {...props} />);
  fireEvent.click(screen.getByRole('button', { name: /物資分配/ }));
  return props;
}

describe('supply helpers', () => {
  it('searches name, place, people and category, ignoring spaces and case', () => {
    expect(supplyMatches(resources[0], '紅色 行李')).toBe(true);
    expect(supplyMatches(resources[0], '阿美')).toBe(true);
    expect(supplyMatches(resources[2], '阿強')).toBe(true);
    expect(supplyMatches(resources[2], '回禮禮物', { favours: '回禮禮物' })).toBe(true);
    expect(supplyMatches(resources[1], '阿美')).toBe(false);
  });

  it('lists zones that are not built-in categories once, in order', () => {
    expect(customSupplyCategories([...resources, { category: '女家' }], { favours: 'x', other: 'y' }))
      .toEqual(['女家', '婚宴場地']);
  });

  it('shrinks photos to fit without enlarging small ones', () => {
    expect(fitWithin(4000, 3000, 480)).toEqual({ width: 480, height: 360 });
    expect(fitWithin(300, 200, 480)).toEqual({ width: 300, height: 200 });
  });
});

describe('物資分配 tab', () => {
  it('finds an item with its photo, place, holder and rundown slot', () => {
    show();
    fireEvent.change(screen.getByRole('searchbox', { name: '搜尋物資' }), { target: { value: '行李篋' } });
    expect(screen.getByText('紅色拖鞋')).toBeInTheDocument();
    expect(screen.queryByText('簽名筆')).toBeNull();
    expect(screen.getByText('紅色行李篋')).toBeInTheDocument();
    expect(screen.getByText('阿美')).toBeInTheDocument();
    expect(screen.getByText('⏰ 10:00 敬茶')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '睇大「紅色拖鞋」嘅相' }));
    expect(within(screen.getByRole('dialog')).getByRole('img')).toHaveAttribute('src', PHOTO);
    fireEvent.change(screen.getByRole('searchbox', { name: '搜尋物資' }), { target: { value: '冇呢樣' } });
    expect(screen.getByText('搵唔到符合嘅物資')).toBeInTheDocument();
  });

  it('gives zones such as 女家 their own filter', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: '女家 (1)' }));
    expect(screen.getByText('紅色拖鞋')).toBeInTheDocument();
    expect(screen.queryByText('回禮福袋')).toBeNull();
  });

  it('keeps the add form open, carrying the zone and place over', () => {
    const props = show();
    fireEvent.click(screen.getByRole('button', { name: /加入物資/ }));
    fireEvent.change(screen.getByRole('combobox', { name: '分類' }), { target: { value: '女家' } });
    fireEvent.change(screen.getByPlaceholderText('例：紅色行李篋、姊妹 A 手袋'), { target: { value: '藍色篋' } });
    fireEvent.change(screen.getByRole('combobox', { name: '用喺流程邊一項' }), { target: { value: 'r2' } });
    const name = screen.getByRole('textbox', { name: '物資名稱' });
    fireEvent.change(name, { target: { value: '門聯' } });
    fireEvent.click(screen.getByRole('button', { name: '新增' }));
    fireEvent.change(name, { target: { value: '喜字貼' } });
    fireEvent.submit(name.closest('form'));
    expect(props.onUpsertResource).toHaveBeenCalledTimes(2);
    expect(props.onUpsertResource.mock.calls[1][0]).toMatchObject({
      label: '喜字貼', category: '女家', location: '藍色篋', rundownId: 'r2', photo: null, checked: false,
    });
    expect(name).toHaveValue('');
    expect(screen.getByText('已加入：喜字貼、門聯')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    expect(screen.queryByRole('textbox', { name: '物資名稱' })).toBeNull();
  });

  it('lists rundown slots in time order', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /加入物資/ }));
    const options = within(screen.getByRole('combobox', { name: '用喺流程邊一項' })).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['唔連結', '10:00 敬茶', '18:30 入席']);
  });

  it('keeps the photo, place and slot when an item is edited', () => {
    const props = show();
    fireEvent.click(screen.getAllByRole('button', { name: '編輯物資' })[0]);
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    expect(props.onUpsertResource).toHaveBeenCalledWith(expect.objectContaining({
      id: 's1', category: '女家', location: '紅色行李篋', rundownId: 'r1', photo: PHOTO,
    }));
  });
});

describe('Big Day in English', () => {
  it('labels the tabs, supply filters and add button in English', () => {
    act(() => setUiLang('en'));
    render(<WeddingDay rundown={rundown} resources={resources} teaCeremony={[]} playlist={[]}
      currentUser={{ uid: 'u-owner' }} helpers={[]} showToast={vi.fn()} ownerNames={{}} vendors={[]}
      ownerUid="owner-1" eventId="e-1" rundownCommentPathFor={() => null} resourceCommentPathFor={() => null} />);
    expect(screen.getByRole('button', { name: /Rundown/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Supplies/ }));
    expect(screen.getByRole('searchbox', { name: 'Search supplies' })).toBeInTheDocument();
    expect(screen.getAllByText(/Favours/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Add supply/ })).toBeInTheDocument();
  });
});
