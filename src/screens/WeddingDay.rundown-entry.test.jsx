// 2026-12-17 — Acceptance tests for the 大日流程 entry report: time
// safety, confirmations, reusable names, duplicate, template, import.
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { WeddingDay } from './WeddingDay';

afterEach(() => cleanup());

// A tiny in-memory stand-in for the Firestore listener.
function Harness({ initial = [], log = vi.fn(), ...props }) {
  const [rows, setRows] = useState(initial);
  const upsertMany = (items) => {
    log(items);
    setRows((cur) => {
      const map = new Map(cur.map((r) => [r.id, r]));
      items.forEach((d) => map.set(d.id, { ...map.get(d.id), ...d }));
      return [...map.values()];
    });
  };
  return (
    <WeddingDay
      rundown={rows}
      resources={[]}
      teaCeremony={[]}
      playlist={[]}
      onUpsertRundown={(d) => upsertMany([d])}
      onBulkUpsertRundown={upsertMany}
      onBulkDeleteRundown={(ids) => setRows((c) => c.filter((r) => !ids.includes(r.id)))}
      onDeleteRundown={() => {}}
      currentUser={{ uid: 'u' }}
      ownerNames={{ boyName: '志明', girlName: '春嬌' }}
      rundownCommentPathFor={() => null}
      resourceCommentPathFor={() => null}
      {...props}
    />
  );
}
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
const titles = () =>
  [...document.querySelectorAll('[data-rundown-title]')].map((e) => e.dataset.rundownTitle);

const entry = { id: 'a', title: '彩排', startTime: '16:30', durationMin: 30, group: 'reception', location: '酒樓' };

describe('大日流程 entry form', () => {
  it('editing the start leaves the saved end alone', () => {
    const log = vi.fn();
    render(<Harness initial={[entry]} log={log} />);
    click('編輯');
    type('開始時間', '16:45');
    expect(screen.getByLabelText('結束時間')).toHaveValue('17:00');
    click('儲存');
    expect(log.mock.calls[0][0][0]).toMatchObject({ startTime: '16:45', durationMin: 15 });
  });

  it('cannot save an end before the start without the midnight override', () => {
    const log = vi.fn();
    render(<Harness initial={[entry]} log={log} />);
    click('編輯');
    type('開始時間', '18:00');
    expect(screen.getByRole('button', { name: '儲存' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/跨越午夜/));
    click('儲存');
    // 23 hours: allowed, but still asks first.
    expect(log).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toHaveTextContent('23 小時');
  });

  it('asks before saving a 12-hour entry, then saves on confirm', () => {
    const log = vi.fn();
    render(<Harness log={log} />);
    click('加入新流程');
    type('流程標題', '迎接新郎');
    type('開始時間', '09:15');
    type('結束時間', '21:30');
    click('新增');
    expect(log).not.toHaveBeenCalled();
    click('冇錯，照樣儲存');
    expect(log.mock.calls[0][0][0]).toMatchObject({ durationMin: 735 });
  });

  it('cancel discards the draft', () => {
    render(<Harness initial={[entry]} />);
    click('加入新流程');
    type('流程標題', '打錯咗');
    click('取消');
    click('加入新流程');
    expect(screen.getByLabelText('流程標題')).toHaveValue('');
    click('取消');
    click('編輯');
    type('流程標題', '打錯咗');
    click('取消');
    click('編輯');
    expect(screen.getByLabelText('流程標題')).toHaveValue('彩排');
  });

  it('editing keeps the assigned merchant', () => {
    const log = vi.fn();
    render(
      <Harness initial={[{ ...entry, assignedVendorUid: 'v1', assignedVendorName: 'Studio' }]} log={log} />,
    );
    click('編輯');
    type('備註', 'x');
    click('儲存');
    expect(log.mock.calls[0][0][0]).toMatchObject({ assignedVendorUid: 'v1', assignedVendorName: 'Studio' });
  });

  it('a name typed once is selectable on the next entry', () => {
    render(<Harness />);
    click('加入新流程');
    type('流程標題', '彩排');
    click(/自行輸入名/);
    type('自行輸入名', '表姊 KC');
    click('加入');
    click('新增');
    click('加入新流程');
    const picker = screen.getByLabelText('加入負責人');
    expect(within(picker).getByRole('option', { name: '表姊 KC' })).toBeInTheDocument();
    expect(within(picker).getByRole('option', { name: 'MC' })).toBeInTheDocument();
  });

  it('the picker stays usable after the only invited helper is picked', () => {
    render(<Harness helpers={[{ id: 'h1', displayName: 'Brenda', email: 'b@example.com', status: 'invited' }]} />);
    click('加入新流程');
    type('加入負責人', 'h:h1');
    const picker = screen.getByLabelText('加入負責人');
    expect(picker).toBeEnabled();
    expect(picker).toHaveTextContent('已邀請嘅全部已經揀咗');
    expect(screen.getByTitle('已邀請，待接受')).toHaveTextContent('Brenda');
  });
});

describe('大日流程 list and bulk tools', () => {
  it('duplicates an entry into a new one', () => {
    render(<Harness initial={[entry]} />);
    click('複製');
    type('流程標題', '彩排二');
    click('新增');
    expect(titles()).toEqual(['彩排', '彩排二']);
  });

  it('fills an empty project from the template, filters by role, and undoes', () => {
    render(<Harness />);
    click(/套用一般流程範本/);
    click(/^加入 \d+ 項$/);
    expect(titles().length).toBeGreaterThan(40);
    type('按負責人篩選', 'mc');
    expect(titles()).toContain('主持證婚儀式');
    expect(titles()).not.toContain('迎賓帶位');
    click('復原');
    expect(titles()).toEqual([]);
  });

  it('imports pasted rows and skips ones already there', () => {
    render(<Harness initial={[entry]} />);
    click(/由試算表貼上/);
    type('貼上流程表', '16:30\t彩排\tMC\n17:30-18:00\t證婚\t新人');
    expect(screen.getByText(/1 項已經喺流程入面/)).toBeInTheDocument();
    click('加入 1 項');
    expect(titles()).toEqual(['彩排', '證婚']);
  });

  it('an empty filter says so and can be cleared', () => {
    render(<Harness initial={[entry]} />);
    click(/送客/);
    expect(screen.getByText('該分類暫無流程')).toBeInTheDocument();
    click('清除篩選');
    expect(titles()).toEqual(['彩排']);
  });

  it('merges a free-typed copy of an invited helper on request only', () => {
    const log = vi.fn();
    render(
      <Harness
        log={log}
        initial={[{ ...entry, assignedHelpers: [{ id: 'custom-1', name: 'Brenda', uid: '' }] }]}
        helpers={[{ id: 'h1', displayName: 'Brenda', email: 'b@example.com', status: 'invited' }]}
      />,
    );
    expect(log).not.toHaveBeenCalled();
    click('係，合併');
    expect(log.mock.calls[0][0]).toEqual([
      { id: 'a', assignedHelpers: [{ id: 'h1', name: 'Brenda', uid: '' }] },
    ]);
    expect(screen.queryByRole('button', { name: '係，合併' })).toBeNull();
  });

  it('long notes expand', () => {
    render(<Harness initial={[{ ...entry, notes: '一\n二\n三\n四' }]} />);
    click('顯示全部');
    expect(screen.getByRole('button', { name: '收起' })).toBeInTheDocument();
  });
});
