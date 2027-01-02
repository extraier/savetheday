import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../lib/firebase', () => ({ functions: {} }));
const real = await import('../lib/rundownShare');
const { default: RundownSharePage } = await import('./RundownSharePage');
const { RundownSharePanel } = await import('../components/RundownSharePanel');

afterEach(cleanup);
const slot = { id: 'r1', title: '敬茶', startTime: '10:30', durationMin: 30, location: '女家', cue: '' };
const view = { title: '示範婚禮', date: '', name: '攝影師', slots: [slot], suggestions: [] };
const fail = (code, message = 'x') => vi.fn(async () => { throw Object.assign(new Error(message), { code }); });

describe('RundownSharePage', () => {
  it('sends only what changed and then shows it waiting', async () => {
    const waiting = { id: 's1', from: '阿明', entryId: 'r1', entryTitle: '敬茶', before: { startTime: '10:30' }, change: { startTime: '11:00' }, note: '', status: 'pending', at: 1 };
    const api = { ...real, viewSharedRundown: vi.fn(async () => view), suggestChange: vi.fn(async () => [waiting]) };
    render(<RundownSharePage token="t" api={api} />);
    expect(await screen.findByText('10:30–11:00')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '提議修改 敬茶' }));
    const form = within(screen.getByRole('form'));
    fireEvent.change(form.getByLabelText('你嘅名'), { target: { value: '阿明' } });
    fireEvent.change(form.getByLabelText('開始'), { target: { value: '11:00' } });
    fireEvent.change(form.getByLabelText('完結'), { target: { value: '11:30' } });
    fireEvent.click(form.getByRole('button', { name: '送俾新人批准' }));
    expect(await screen.findByText('等新人批准')).toBeInTheDocument();
    expect(api.suggestChange).toHaveBeenCalledWith('t', { entryId: 'r1', from: '阿明', change: { startTime: '11:00' }, note: '' });
  });

  it('keeps the form and explains when sending fails', async () => {
    const api = { ...real, viewSharedRundown: vi.fn(async () => view), suggestChange: fail('functions/invalid-argument', 'empty') };
    render(<RundownSharePage token="t" api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: '提議修改 敬茶' }));
    fireEvent.change(screen.getByLabelText('你嘅名'), { target: { value: 'a' } });
    fireEvent.submit(screen.getByRole('form'));
    expect(await screen.findByRole('alert')).toHaveTextContent('未有改動');
  });

  it('says so when the link was cancelled', async () => {
    render(<RundownSharePage token="t" api={{ ...real, viewSharedRundown: fail('functions/not-found') }} />);
    expect(await screen.findByText(/已經取消/)).toBeInTheDocument();
  });
});

describe('RundownSharePanel', () => {
  const pending = { id: 's1', linkName: '攝影師', from: '阿明', entryId: 'r1', entryTitle: '敬茶', before: { startTime: '10:30' }, change: { startTime: '11:00' }, note: '', status: 'pending', at: 1 };

  it('asks before overwriting an item the couple changed meanwhile', async () => {
    const api = {
      ...real,
      getRundownShare: vi.fn(async () => ({ links: [], suggestions: [pending] })),
      decideSuggestion: vi.fn()
        .mockResolvedValueOnce({ conflict: true, suggestions: [pending] })
        .mockResolvedValueOnce({ conflict: false, suggestions: [{ ...pending, status: 'approved' }] }),
    };
    render(<RundownSharePanel ownerUid="o" eventId="e" api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: '批准' }));
    fireEvent.click(await screen.findByRole('button', { name: '照樣批准' }));
    await waitFor(() => expect(screen.queryByText('1 個建議等你批准')).toBeNull());
    expect(api.decideSuggestion.mock.calls.map(([, a]) => a.force)).toEqual([false, true]);
  });

  it('makes a named link, notes off unless ticked', async () => {
    const api = {
      ...real,
      getRundownShare: vi.fn(async () => ({ links: [], suggestions: [] })),
      createShareLink: vi.fn(async () => [{ id: 'l1', name: '化妝師', token: 'x', showNotes: false }]),
    };
    render(<RundownSharePanel ownerUid="o" eventId="e" api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: /分享俾商戶/ }));
    fireEvent.change(screen.getByLabelText('俾邊個？'), { target: { value: '化妝師' } });
    fireEvent.click(screen.getByRole('button', { name: '開連結' }));
    expect(await screen.findByText('化妝師')).toBeInTheDocument();
    expect(api.createShareLink).toHaveBeenCalledWith({ ownerUid: 'o', eventId: 'e' }, { name: '化妝師', showNotes: false });
  });
});
