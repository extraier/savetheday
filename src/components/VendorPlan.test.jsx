import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ docs: {}, call: vi.fn(), android: false }));
vi.mock('../lib/firebase', () => ({ db: {}, appId: 'app', functions: {} }));
vi.mock('../lib/nativeShell', () => ({ isAndroidApp: () => h.android }));
vi.mock('firebase/functions', () => ({ httpsCallable: () => h.call }));
vi.mock('firebase/firestore', () => {
  const snap = (path) => ({ exists: () => Boolean(h.docs[path]), data: () => h.docs[path] });
  return {
    doc: (_db, ...parts) => parts.join('/'),
    getDoc: async (path) => snap(path),
    onSnapshot: (path, next) => {
      next(snap(path));
      return () => {};
    },
  };
});

import { VendorPlanCard } from './VendorPlanCard';
import { VendorPlanModal, VendorPlanSwitch } from './VendorPlanAdmin';
import { normalizeLiveVendor } from '../lib/vendorPure';
import { portfolioLimit } from '../lib/vendorPlan';
import { setUiLang } from '../lib/uiLang';
import { categoryLabelFor } from '../lib/config';

const DAY = 24 * 60 * 60 * 1000;
const vendor = { vendorUid: 'v1', name: '測試商戶', planTier: 'pro' };

beforeEach(() => {
  h.docs = {};
  h.android = false;
  h.call.mockReset().mockResolvedValue({ data: { ok: true, tier: 'premium' } });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

describe('merchant plan card', () => {
  const trial = () => {
    const until = Date.now() + 10 * DAY;
    h.docs['vendorPlans/v1'] = { tier: 'pro', status: 'trial', until, coveredUntil: until };
    h.docs['artifacts/app/platform/paymentSettings'] = { fpsId: '1234567', fpsAccountName: 'Test' };
  };

  it('is hidden while plans are off', () => {
    trial();
    const { container } = render(<VendorPlanCard vendor={{ ...vendor, planTier: undefined }} />);
    expect(container.innerHTML).toBe('');
  });

  it('shows the trial, prices and FPS on the web', async () => {
    trial();
    render(<VendorPlanCard vendor={vendor} />);
    expect(screen.getByText(/尚餘 10 日/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '查看計劃同付款方法' }));
    expect(screen.getByText('每月 HK$88，或每年 HK$845')).toBeTruthy();
    expect(screen.getByText('每月 HK$388，或每年 HK$3,725')).toBeTruthy();
    expect(await screen.findByText('1234567')).toBeTruthy();
  });

  it('shows the same prices in English', async () => {
    trial();
    act(() => setUiLang('en'));
    try {
      render(<VendorPlanCard vendor={vendor} />);
      expect(screen.getByText(/10 days left/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'See plans and how to pay' }));
      expect(screen.getByText('HK$88 a month, or HK$845 a year')).toBeTruthy();
      expect(screen.getByText('HK$388 a month, or HK$3,725 a year')).toBeTruthy();
      expect(await screen.findByText('1234567')).toBeTruthy();
    } finally {
      act(() => setUiLang('zh'));
    }
  });

  it('translates category labels only in English', () => {
    expect(categoryLabelFor('攝影攝錄 · 婚禮攝影師', 'en')).toBe('Photo & video · Wedding photographer');
    expect(categoryLabelFor('攝影攝錄 · 婚禮攝影師', 'zh')).toBe('攝影攝錄 · 婚禮攝影師');
    expect(categoryLabelFor('舊分類', 'en')).toBe('舊分類');
  });

  it('explains an open trial, and the free quotes left', () => {
    h.docs['vendorPlans/v1'] = {
      tier: 'pro', status: 'trial', until: null, coveredUntil: null, trialEnquiries: [1], payments: [{ tier: 'pro' }],
    };
    const { container, unmount } = render(<VendorPlanCard vendor={vendor} />);
    expect(container.textContent).toContain('而家收到 1 個');
    expect(container.textContent).toContain('已付款嘅 Pro 會喺試用完結後先開始計');
    expect(container.textContent).not.toMatch(/NaN|1970/);
    unmount();
    const month = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);
    h.docs['vendorPlans/v1'] = { tier: 'free', status: 'free', until: null, coveredUntil: null, quotes: { month, count: 2 } };
    render(<VendorPlanCard vendor={{ ...vendor, planTier: 'free' }} />);
    expect(screen.getByText(/今個月已用 2 次/)).toBeTruthy();
  });

  it('shows the enquiry count to admins while the end date is open', () => {
    h.docs['vendorPlans/v1'] = { tier: 'pro', status: 'trial', until: null, coveredUntil: null, trialEnquiries: [1, 2] };
    render(<VendorPlanModal vendor={vendor} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByText(/未定完結日，收到 2\/3 個查詢/)).toBeTruthy();
  });

  it('shows no price or payment route in the Android app', () => {
    h.android = true;
    trial();
    const { container } = render(<VendorPlanCard vendor={vendor} />);
    expect(container.textContent).toContain('免費試用');
    expect(container.textContent).not.toMatch(/HK\$|付款|FPS|升級/);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('admin payments', () => {
  it('prefills the price, records once, and keeps the id for a retry', async () => {
    const onSaved = vi.fn();
    render(<VendorPlanModal vendor={vendor} onClose={() => {}} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('計劃'), { target: { value: 'premium' } });
    fireEvent.change(screen.getByLabelText('期限'), { target: { value: '12' } });
    expect(screen.getByLabelText('實收金額（HK$）').value).toBe('3725');
    h.call.mockRejectedValueOnce(new Error('斷線'));
    fireEvent.click(screen.getByRole('button', { name: '標記已付' }));
    expect((await screen.findByRole('alert')).textContent).toBe('斷線');
    fireEvent.click(screen.getByRole('button', { name: '標記已付' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('premium'));
    const [a, b] = h.call.mock.calls.map(([x]) => x);
    expect(b).toMatchObject({ action: 'record', vendorUid: 'v1', tier: 'premium', months: 12, amount: 3725 });
    expect(b.id).toBe(a.id);
  });

  it('refuses an empty amount', () => {
    render(<VendorPlanModal vendor={vendor} onClose={() => {}} onSaved={() => {}} />);
    fireEvent.change(screen.getByLabelText('實收金額（HK$）'), { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: '標記已付' }));
    expect(h.call).not.toHaveBeenCalled();
  });

  it('asks before switching plans on', async () => {
    const onState = vi.fn();
    render(<VendorPlanSwitch onState={onState} onChanged={() => {}} />);
    expect(onState).toHaveBeenCalledWith(false);
    window.confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: '開啟' }));
    expect(h.call).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '開啟' })));
    expect(h.call).toHaveBeenCalledWith({ action: 'open' });
  });
});

describe('what couples see', () => {
  const raw = { status: 'approved', name: 'A', portfolio: ['1', '2', '3', '4', '5', '6', '7'], portfolioCount: 7 };
  it('shows five items on 基本版, all on others, and lifts Premium', () => {
    expect(normalizeLiveVendor('a', { ...raw, planTier: 'free' })).toMatchObject({ portfolioCount: 5, featured: false });
    expect(normalizeLiveVendor('a', { ...raw, planTier: 'free' }).portfolio).toHaveLength(5);
    expect(normalizeLiveVendor('a', raw).portfolio).toHaveLength(7);
    expect(normalizeLiveVendor('a', { ...raw, planTier: 'premium' }).featured).toBe(true);
  });
  it('lets 基本版 keep what is saved but not add more', () => {
    expect(portfolioLimit({ planTier: 'free', portfolio: raw.portfolio })).toBe(7);
    expect(portfolioLimit({ planTier: 'free', portfolio: ['1'] })).toBe(5);
    expect(portfolioLimit({})).toBe(100);
  });
});
