import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../lib/firebase', () => ({ functions: {} }));
const real = await import('../lib/shotList');
const { default: ShotListPage } = await import('./ShotListPage');

afterEach(cleanup);

describe('ShotListPage', () => {
  it('lets the photographer tick, with no edit controls', async () => {
    const shots = [{ id: 's1', title: '交換戒指', note: '', rundownId: 'r1', done: false }];
    const api = {
      ...real,
      getShotList: vi.fn(async () => ({ title: '示範婚禮', shots, slots: [{ id: 'r1', title: '證婚', startTime: '15:00' }] })),
      tickShot: vi.fn(async () => [{ ...shots[0], done: true }]),
    };
    render(<ShotListPage token="t" api={api} />);
    expect(await screen.findByText('示範婚禮')).toBeInTheDocument();
    expect(screen.getByText('15:00 證婚', { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /刪除/ })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: '交換戒指' }));
    await waitFor(() => expect(screen.getByTestId('shot-progress')).toHaveTextContent('已影 1 / 1'));
    expect(api.tickShot).toHaveBeenCalledWith({ token: 't' }, 's1', true);
  });

  it('says so when the link was cancelled', async () => {
    const api = { ...real, getShotList: vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'functions/not-found' }); }) };
    render(<ShotListPage token="t" api={api} />);
    expect(await screen.findByText('呢條連結已經取消，請問新人攞過一條新連結。')).toBeInTheDocument();
  });
});
