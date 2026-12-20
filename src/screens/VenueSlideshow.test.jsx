import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

vi.mock('../lib/firebase', () => ({ functions: {}, db: {}, auth: {}, appId: 'demo' }));
const { default: VenueSlideshow } = await import('./VenueSlideshow');

afterEach(() => { cleanup(); vi.useRealTimers(); });

const slides = [
  { kind: 'message', id: 'g1', name: '示範甲', text: '百年好合', at: 3 },
  { kind: 'photo', id: 'p1', url: 'https://cdn.savetheday.io/photos/e/g/1.jpg', name: '示範乙', caption: '', at: 2 },
];

describe('VenueSlideshow', () => {
  it('shows a message card, then moves on to the photo', async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => ({ title: '示範婚禮', slides }));
    render(<VenueSlideshow token="t" load={load} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByText('百年好合')).toBeInTheDocument();
    expect(screen.getByText('— 示範甲')).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(10_000); });
    expect(screen.getByAltText('示範乙 上載嘅相')).toHaveAttribute('src', slides[1].url);
  });

  it('uses the colour the couple picked', async () => {
    const load = vi.fn(async () => ({ title: '示範婚禮', slides, theme: 'red' }));
    render(<VenueSlideshow token="t" load={load} />);
    await screen.findByText('百年好合');
    expect(screen.getByTestId('venue-slideshow')).toHaveAttribute('data-theme', 'red');
  });

  it('says so when the link was cancelled', async () => {
    const load = vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'functions/not-found' }); });
    render(<VenueSlideshow token="t" load={load} />);
    expect(await screen.findByText('呢條投影連結已經取消')).toBeInTheDocument();
  });

  it('waits nicely when nothing has been shared yet', async () => {
    const load = vi.fn(async () => ({ title: '示範婚禮', slides: [] }));
    render(<VenueSlideshow token="t" load={load} />);
    expect(await screen.findByText('嘉賓上載嘅相同祝福會喺呢度出現')).toBeInTheDocument();
  });
});
