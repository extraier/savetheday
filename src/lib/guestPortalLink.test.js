import { describe, expect, it } from 'vitest';
import { guestPortalLinkProblem } from './guestPortalLink';

describe('guestPortalLinkProblem', () => {
  it('is quiet outside guest mode and while redemption is in flight', () => {
    expect(guestPortalLinkProblem({
      isGuestMode: false,
      redeemStatus: 'error',
      bootstrapFailed: true,
      hasGuest: false,
    })).toBeNull();
    expect(guestPortalLinkProblem({
      isGuestMode: true,
      redeemStatus: 'pending',
      bootstrapFailed: false,
      hasGuest: false,
    })).toBeNull();
  });

  it('surfaces a failed share-token redemption', () => {
    expect(guestPortalLinkProblem({
      isGuestMode: true,
      redeemStatus: 'error',
      bootstrapFailed: false,
      hasGuest: false,
    })).toBe('redeem-failed');
  });

  it('surfaces a bootstrap failure once redemption succeeded and no guest loaded', () => {
    expect(guestPortalLinkProblem({
      isGuestMode: true,
      redeemStatus: 'ok',
      bootstrapFailed: true,
      hasGuest: false,
    })).toBe('bootstrap-failed');
    expect(guestPortalLinkProblem({
      isGuestMode: true,
      redeemStatus: 'ok',
      bootstrapFailed: true,
      hasGuest: true,
    })).toBeNull();
  });
});

describe('guestLinkErrorText', () => {
  it('adds the failed check or callable code for support', async () => {
    const { guestLinkErrorText, GUEST_LINK_ERROR_MESSAGE } = await import('./guestPortalLink');
    expect(guestLinkErrorText(null)).toBe(GUEST_LINK_ERROR_MESSAGE);
    expect(guestLinkErrorText({ code: 'functions/permission-denied', details: { reason: 'device' } }))
      .toBe(`${GUEST_LINK_ERROR_MESSAGE}（錯誤編號：device）`);
    expect(guestLinkErrorText({ code: 'functions/already-exists' }))
      .toBe(`${GUEST_LINK_ERROR_MESSAGE}（錯誤編號：already-exists）`);
  });
});
