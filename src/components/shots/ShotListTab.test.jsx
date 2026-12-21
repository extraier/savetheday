import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { setUiLang } from '../../lib/uiLang';

vi.mock('../../lib/firebase', () => ({ functions: {} }));
const real = await import('../../lib/shotList');
const { ShotListTab } = await import('./ShotListTab');

afterEach(() => {
  cleanup();
  act(() => setUiLang('zh'));
});

function fakeApi(initial = []) {
  let shots = initial;
  return {
    ...real,
    getShotList: vi.fn(async () => ({ shots, linkToken: null })),
    saveShotList: vi.fn(async ({ shots: next }) => { shots = next.map((s) => ({ done: false, ...s })); return shots; }),
    tickShot: vi.fn(async (_who, id, done) => { shots = shots.map((s) => (s.id === id ? { ...s, done } : s)); return shots; }),
    setShotListLink: vi.fn(async ({ action }) => (action === 'create' ? 'T'.repeat(32) : null)),
  };
}

const rundown = [
  { id: 'r2', title: '切蛋糕', startTime: '21:00' },
  { id: 'r1', title: '敬茶', startTime: '10:30' },
];

describe('ShotListTab', () => {
  it('starts from the common shots', async () => {
    const api = fakeApi();
    render(<ShotListTab ownerUid="o" eventId="e" rundown={rundown} api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: /用常見鏡頭開始/ }));
    await waitFor(() => expect(screen.getByTestId('shot-progress')).toHaveTextContent(`已影 0 / ${real.SHOT_TEMPLATE.length}`));
    expect(api.saveShotList.mock.calls[0][0]).toMatchObject({ ownerUid: 'o', eventId: 'e' });
  });

  it('adds a shot linked to a rundown slot, ticks it, and shares the list', async () => {
    const api = fakeApi();
    render(<ShotListTab ownerUid="o" eventId="e" rundown={rundown} api={api} />);
    fireEvent.change(await screen.findByLabelText('鏡頭'), { target: { value: '外婆同新娘' } });
    const select = screen.getByLabelText('連去大日流程（可選）');
    expect([...select.options].map((o) => o.textContent)).toEqual(['唔連', '10:30 敬茶', '21:00 切蛋糕']);
    fireEvent.change(select, { target: { value: 'r1' } });
    fireEvent.click(screen.getByRole('button', { name: /加入/ }));
    expect(await screen.findByText('10:30 敬茶', { selector: 'span' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: '外婆同新娘' }));
    await waitFor(() => expect(screen.getByTestId('shot-progress')).toHaveTextContent('已影 1 / 1'));
    fireEvent.click(screen.getByRole('button', { name: /開分享連結/ }));
    expect(await screen.findByTestId('shot-link-url')).toHaveTextContent(`https://savetheday.io/?shot-list=${'T'.repeat(32)}`);
  });

  it('shows the empty state and add form in English', async () => {
    act(() => setUiLang('en'));
    render(<ShotListTab ownerUid="o" eventId="e" rundown={rundown} api={fakeApi()} />);
    expect(await screen.findByRole('button', { name: /Start with common shots/ })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Add a shot' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create share link/ })).toBeInTheDocument();
  });
});
