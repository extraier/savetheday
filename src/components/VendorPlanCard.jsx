// VendorPlanCard — the merchant's own plan: what they are on, until when,
// and how to continue. Hidden while merchant plans are switched off.
// The Android app shows the status only: no prices and no way to pay.

import { useEffect, useState } from 'react';
import { useUiLang } from '../lib/uiLang';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { BadgeCheck, Check } from 'lucide-react';
import { db, appId } from '../lib/firebase';
import { isAndroidApp } from '../lib/nativeShell';
import {
  FREE_QUOTES_PER_MONTH,
  PLAN_FEATURES,
  PLAN_LABELS,
  PLAN_PRICES,
  TRIAL_DAYS,
  TRIAL_ENQUIRIES,
  daysLeft,
  lastDay,
  quotesUsed,
} from '../lib/vendorPlan';

const money = (n) => `HK$${n.toLocaleString('en-US')}`;

const PLAN_LABELS_EN = { free: 'Basic', pro: 'Pro Verified', premium: 'Premium' };
const PLAN_FEATURES_EN = {
  pro: ['Up to 100 portfolio items', 'Verified vendor badge', 'Unlimited quotes', 'Shown in AI matching', 'Basic performance stats'],
  premium: ['Everything in Pro', 'Priority “Recommended” placement in the vendor guide'],
};

function statusText(plan, tx = (zh) => zh) {
  if (plan.status === 'free') {
    return tx(
      `永久免費。每月可報價 ${FREE_QUOTES_PER_MONTH} 次，今個月已用 ${quotesUsed(plan)} 次；回覆訊息冇限制。作品集會保留，商戶指南顯示頭 5 項。`,
      `Free forever. ${FREE_QUOTES_PER_MONTH} quotes a month, ${quotesUsed(plan)} used this month; replies are unlimited. Your portfolio is kept, and the vendor guide shows the first 5 items.`,
    );
  }
  if (!plan.until) {
    const waiting = plan.payments?.some((p) => p.tier === 'pro' && !p.voided);
    const got = plan.trialEnquiries?.length || 0;
    return tx(
      `試用最少 ${TRIAL_DAYS} 日，而且收到 ${TRIAL_ENQUIRIES} 個新人查詢先會完結。而家收到 ${got} 個。完結前會先通知你。${waiting ? '已付款嘅 Pro 會喺試用完結後先開始計。' : ''}`,
      `The trial lasts at least ${TRIAL_DAYS} days and ends only after ${TRIAL_ENQUIRIES} enquiries from couples. You have ${got} so far. We will tell you before it ends.${waiting ? ' Your paid Pro starts when the trial ends.' : ''}`,
    );
  }
  const days = daysLeft(plan.until);
  const end = lastDay(plan.until);
  const left = tx(`尚餘 ${days} 日，至 ${end}`, `${days} days left, until ${end}`);
  if (!plan.coveredUntil) return tx(`${left}。之後會返回免費 Pro 試用。`, `${left}. After that you go back to the free Pro trial.`);
  if (plan.coveredUntil > plan.until) {
    const paidEnd = lastDay(plan.coveredUntil);
    return tx(`${left}。之後仲有已付款嘅日數，至 ${paidEnd}。`, `${left}. Then your paid days run until ${paidEnd}.`);
  }
  return tx(`${left}。之後會轉為免費基本版，唔會自動收費。`, `${left}. After that you move to the free Basic plan. You will not be charged automatically.`);
}

export function VendorPlanCard({ vendor }) {
  const { t: tx } = useUiLang();
  const uid = vendor?.vendorUid || vendor?.id;
  const planned = Boolean(vendor?.planTier);
  const [plan, setPlan] = useState(null);
  const [pay, setPay] = useState(null);
  const [open, setOpen] = useState(false);
  const android = isAndroidApp();

  useEffect(() => {
    if (!uid || !planned) return undefined;
    return onSnapshot(
      doc(db, 'vendorPlans', uid),
      (snap) => setPlan(snap.exists() ? snap.data() : null),
      () => setPlan(null),
    );
  }, [uid, planned]);

  useEffect(() => {
    if (!open || android) return undefined;
    let live = true;
    getDoc(doc(db, `artifacts/${appId}/platform/paymentSettings`))
      .then((snap) => live && setPay(snap.data() || {}))
      .catch(() => live && setPay({}));
    return () => {
      live = false;
    };
  }, [open, android]);

  if (!planned || !plan) return null;
  const soon = plan.coveredUntil && daysLeft(plan.coveredUntil) <= 14;

  return (
    <section
      aria-label={tx('商戶計劃', 'Vendor plan')}
      className={`mb-6 rounded-2xl border p-5 shadow-sm ${soon ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'}`}
    >
      <div className="flex items-start gap-3">
        <BadgeCheck className="w-6 h-6 text-emerald-600 flex-shrink-0" />
        <div className="min-w-0">
          <h2 className="font-black text-slate-800">
            {tx(PLAN_LABELS[plan.tier] || plan.tier, PLAN_LABELS_EN[plan.tier])}
            {plan.status === 'trial' && tx('（免費試用）', ' (free trial)')}
          </h2>
          <p className="text-sm text-slate-600 mt-1">{statusText(plan, tx)}</p>
        </div>
      </div>

      {!android && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="mt-4 min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700"
        >
          {open ? tx('收起', 'Hide') : tx('查看計劃同付款方法', 'See plans and how to pay')}
        </button>
      )}

      {open && !android && (
        <div className="mt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {['pro', 'premium'].map((tier) => (
              <div key={tier} className="rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="font-bold text-slate-800">{tx(PLAN_LABELS[tier], PLAN_LABELS_EN[tier])}</h3>
                <p className="text-sm text-slate-700 mt-1">
                  {tx(`每月 ${money(PLAN_PRICES[tier][1])}，或每年 ${money(PLAN_PRICES[tier][12])}`, `${money(PLAN_PRICES[tier][1])} a month, or ${money(PLAN_PRICES[tier][12])} a year`)}
                </p>
                <ul className="mt-3 space-y-1.5 text-sm text-slate-600">
                  {PLAN_FEATURES[tier].map((f, i) => (
                    <li key={f} className="flex gap-2">
                      <Check className="w-4 h-4 mt-0.5 text-emerald-600 flex-shrink-0" />
                      {tx(f, PLAN_FEATURES_EN[tier]?.[i])}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-4 text-sm text-slate-700 leading-relaxed">
            <h3 className="font-bold text-slate-800">{tx('付款方法', 'How to pay')}</h3>
            {pay?.fpsId && (
              <p>
                {tx('轉數快 FPS ID：', 'FPS ID: ')}<strong className="select-all">{pay.fpsId}</strong>
                {pay.fpsAccountName ? `（${pay.fpsAccountName}）` : ''}
              </p>
            )}
            <p>
              {pay?.fpsId
                ? tx('過數後請將收據、商戶名稱同所選計劃電郵至', 'After paying, email the receipt, your business name and the plan you chose to')
                : tx('想升級或續期，請將商戶名稱同所選計劃電郵至', 'To upgrade or renew, email your business name and the plan you chose to')}{' '}
              <a className="underline" href="mailto:support@savetheday.io">support@savetheday.io</a>
              {tx('，我哋確認後會為你開通。', '. We will turn it on once we confirm.')}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
