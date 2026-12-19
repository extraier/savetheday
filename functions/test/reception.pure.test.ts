import { describe, expect, it } from 'vitest';
import {
  canUndoCheckIn,
  findSeatQueryError,
  maskGuestName,
  matchLiveGuests,
  presentFindSeatMatches,
  findSeatAdmission,
  FIND_SEAT_IP_LIMIT,
  FIND_SEAT_TOKEN_LIMIT,
  validateWalkIn,
} from '../src/reception.pure';

describe('reception callables', () => {
  it('masks a crowded find-seat result and keeps a single match readable', () => {
    expect(findSeatQueryError('陳')).toBe('short');
    expect(maskGuestName('陳小明')).toBe('陳*明');
    const live = matchLiveGuests(
      [
        { id: 'g1', name: '蔡美玲', tableNumber: 'T04' },
        { id: 'g2', name: '陳小明', tableNumber: '主家1' },
        { id: 'g3', name: '陳大明', tableNumber: 'T07' },
      ],
      [
        { guestId: 'g1', tableId: 'table-30', assignedAt: 1_700_000_000_000 },
      ],
      [{ id: 'table-30', label: 'T30' }],
      '陳',
    );
    expect(live.matches.map((row) => row.name)).toEqual(['陳*明', '陳*明']);
    expect(live.matches.every((row) => row.tableLabel)).toBe(true);
    const moved = matchLiveGuests(
      [{ id: 'g1', name: '蔡美玲', tableNumber: 'T30' }],
      [{ guestId: 'g1', tableId: 'table-30', assignedAt: 1_700_000_000_000 }],
      [{ id: 'table-30', label: 'T30' }],
      '蔡美玲',
    );
    expect(moved.matches).toEqual([
      { guestDocId: 'g1', name: '蔡美玲', tableLabel: 'T30', tableId: 'table-30' },
    ]);
    expect(presentFindSeatMatches(moved.matches)[0].name).toBe('蔡美玲');
  });

  it('allows 200 searches from one IP within a minute for one wedding', () => {
    for (let n = 1; n <= 200; n += 1) {
      expect(findSeatAdmission({ tokenCount: n, ipCount: n })).toBe('allow');
    }
    expect(findSeatAdmission({
      tokenCount: FIND_SEAT_TOKEN_LIMIT,
      ipCount: 1,
    })).toBe('allow');
    expect(findSeatAdmission({
      tokenCount: FIND_SEAT_TOKEN_LIMIT + 1,
      ipCount: 1,
    })).toBe('block');
    expect(findSeatAdmission({
      tokenCount: 1,
      ipCount: FIND_SEAT_IP_LIMIT + 1,
    })).toBe('block');
  });

  it('checks undo and walk-in input', () => {
    const at = 1_000_000;
    expect(canUndoCheckIn({
      isOwner: false, actorUid: 'h1', scannedBy: 'h1', scannedAt: at, now: at + 9 * 60_000,
    }).ok).toBe(true);
    expect(canUndoCheckIn({
      isOwner: false, actorUid: 'h1', scannedBy: 'h1', scannedAt: at, now: at + 11 * 60_000,
    })).toEqual({ ok: false, reason: 'too-late' });
    expect(validateWalkIn({ name: '即場陳', partySize: 2, tableNumber: 'T12', note: '朋友' })).toMatchObject({
      ok: true, partySize: 2, tableNumber: 'T12',
    });
  });
});

describe('check-in desk helpers', () => {
  it('matches phone digits without +852, spaces, or fewer than four digits', async () => {
    const { matchGuestsByPhone, phoneDigits } = await import('../src/reception.pure');
    expect(phoneDigits('+852 9123 4567')).toBe('91234567');
    const guests = [{ id: 'a', phone: '+852 9123 4567' }, { id: 'b', phone: '6123-4567' }, { id: 'c' }];
    expect(matchGuestsByPhone(guests, '4567')).toEqual(['a', 'b']);
    expect(matchGuestsByPhone(guests, '+852 9123 45')).toEqual(['a']);
    expect(matchGuestsByPhone(guests, '456')).toEqual([]);
  });

  it('accepts whole-dollar cash gifts in cents only', async () => {
    const { validateCashGiftCents } = await import('../src/reception.pure');
    expect(validateCashGiftCents(100000)).toBe(100000);
    expect(validateCashGiftCents(50)).toBeNull();
    expect(validateCashGiftCents(100050)).toBeNull();
    expect(validateCashGiftCents(10_000_100)).toBeNull();
    expect(validateCashGiftCents('1000')).toBeNull();
  });

  it('replaces the cash part and keeps an e-red-packet amount', async () => {
    const { cashGiftTotals } = await import('../src/reception.pure');
    expect(cashGiftTotals(null, 100000)).toEqual({ giftAmount: 1000, cashGiftCents: 100000, hasGifted: true });
    expect(cashGiftTotals({ hasGifted: true, giftAmount: 388 }, 50000))
      .toEqual({ giftAmount: 888, cashGiftCents: 50000, hasGifted: true });
    expect(cashGiftTotals({ hasGifted: true, giftAmount: 888, cashGiftCents: 50000 }, 80000))
      .toEqual({ giftAmount: 1188, cashGiftCents: 80000, hasGifted: true });
  });
});
