import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { WeddingOverview } from './WeddingOverview';
import { ringSegments, weddingOverview } from '../lib/weddingOverview';
import { rsvpSummary } from '../lib/rsvp';

const guests = [
  { id: '1', guestId: 'A', name: '甲', rsvpStatus: 'attending', rsvpPartySize: 2, guestMessage: '恭喜！' },
  { id: '2', guestId: 'B', name: '乙', rsvpStatus: 'declined', guestMessage: '  ' },
  { id: '3', guestId: 'C', name: '丙', linkOpenedAt: { seconds: 1 } },
  { id: '4', guestId: 'D', name: '丁' },
  // A family is one invitation; the member's own reply is covered by it.
  { id: '5', guestId: 'F', name: '家長', isHouseholdParent: true, rsvpStatus: 'attending', rsvpPartySize: 3 },
  { id: '6', guestId: 'F2', name: '成員', householdId: 'F', rsvpStatus: 'attending', guestMessage: '早生貴子' },
  { id: '7', guestId: 'W', name: '即場', source: 'walk-in' },
];

describe('weddingOverview', () => {
  it('counts invitations the same way as the guest list summary', () => {
    const o = weddingOverview(guests, [{ id: 'p1' }, { id: 'p2' }]);
    expect(o.counts).toEqual({ attending: 2, declined: 1, viewed: 1, pending: 1 });
    expect(o.invitations).toBe(5);
    expect(o.heads).toBe(5);
    expect(o.messages).toBe(2);
    expect(o.photos).toBe(2);
    const { total } = rsvpSummary(guests);
    expect(o.invitations).toBe(total.invitations);
    expect(o.heads).toBe(total.heads);
    expect(o.counts.viewed + o.counts.pending).toBe(total.pending);
  });

  it('splits the ring by share and skips empty parts', () => {
    const segs = ringSegments({ attending: 1, declined: 0, viewed: 1, pending: 2 }, 100);
    expect(segs.map((s) => [s.key, s.length, s.offset])).toEqual([
      ['attending', 25, 0], ['viewed', 25, 25], ['pending', 50, 50],
    ]);
    expect(ringSegments({ attending: 0, declined: 0, viewed: 0, pending: 0 }, 100)).toEqual([]);
  });
});

describe('<WeddingOverview>', () => {
  it('shows the counts and sends the couple to the right page', () => {
    const onGo = vi.fn();
    render(<WeddingOverview guests={guests} photos={[]} rsvpEnabled onGo={onGo} />);
    expect(screen.getByText('共 5 份邀請')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'RSVP 回覆比例' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /寄出喜帖/ }));
    fireEvent.click(screen.getByRole('button', { name: /Big Day 流程/ }));
    expect(onGo.mock.calls.map((c) => c[0])).toEqual(['couple-guests', 'wedding-day']);
  });

  it('says what to do when there are no guests yet', () => {
    render(<WeddingOverview guests={[]} photos={[]} rsvpEnabled={false} onGo={() => {}} />);
    expect(screen.getByText(/未有嘉賓/)).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'RSVP 回覆比例' })).toBeNull();
  });
});
