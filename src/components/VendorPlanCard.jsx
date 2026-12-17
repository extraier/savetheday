// VendorPlanCard — the merchant's own plan: what they are on, until when,
// and how to continue. Hidden while merchant plans are switched off.
// The Android app shows the status only: no prices and no way to pay.

import { useEffect, useState } from 'react';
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

function statusText(plan) {
  if (plan.status === 'free') {
    return `永久免費。每月可報價 ${FREE_QUOTES_PER_MONTH} 次，今個月已用 ${quotesUsed(plan)} 次；回覆訊息冇限制。作品集會保留，商戶指南顯示頭 5 項。`;
  }
  if (!plan.until) {
    const waiting = plan.payments?.some((p) => p.tier === 'pro' && !p.voided);
    return `試用最少 ${TRIAL_DAYS} 日，而且收到 ${TRIAL_ENQUIRIES} 個新人查詢先會完結。而家收到 ${plan.trialEnquiries?.length || 0} 個。完結前會先通知你。${waiting ? '已付款嘅 Pro 會喺試用完結後先開始計。' : ''}`;
  }
  const left = `尚餘 ${daysLeft(plan.until)} 日，至 ${lastDay(plan.until)}`;
  if (!plan.coveredUntil) return `${left}。之後會返回免費 Pro 試用。`;
  if (plan.coveredUntil > plan.until) return `${left}。之後仲有已付款嘅日數，至 ${lastDay(plan.coveredUntil)}。`;
  return `${left}。之後會轉為免費基本版，唔會自動收費。`;
}

export function VendorPlanCard({ vendor }) {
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
      aria-label="商戶計劃"
      className={`mb-6 rounded-2xl border p-5 shadow-sm ${soon ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'}`}
    >
      <div className="flex items-start gap-3">
        <BadgeCheck className="w-6 h-6 text-emerald-600 flex-shrink-0" />
        <div className="min-w-0">
          <h2 className="font-black text-slate-800">
            {PLAN_LABELS[plan.tier] || plan.tier}
            {plan.status === 'trial' && '（免費試用）'}
          </h2>
          <p className="text-sm text-slate-600 mt-1">{statusText(plan)}</p>
        </div>
      </div>

      {!android && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="mt-4 min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700"
        >
          {open ? '收起' : '查看計劃同付款方法'}
        </button>
      )}

      {open && !android && (
        <div className="mt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {['pro', 'premium'].map((tier) => (
              <div key={tier} className="rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="font-bold text-slate-800">{PLAN_LABELS[tier]}</h3>
                <p className="text-sm text-slate-700 mt-1">
                  每月 {money(PLAN_PRICES[tier][1])}，或每年 {money(PLAN_PRICES[tier][12])}
                </p>
                <ul className="mt-3 space-y-1.5 text-sm text-slate-600">
                  {PLAN_FEATURES[tier].map((f) => (
                    <li key={f} className="flex gap-2">
                      <Check className="w-4 h-4 mt-0.5 text-emerald-600 flex-shrink-0" />
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-4 text-sm text-slate-700 leading-relaxed">
            <h3 className="font-bold text-slate-800">付款方法</h3>
            {pay?.fpsId && (
              <p>
                轉數快 FPS ID：<strong className="select-all">{pay.fpsId}</strong>
                {pay.fpsAccountName ? `（${pay.fpsAccountName}）` : ''}
              </p>
            )}
            <p>
              {pay?.fpsId ? '過數後' : '想升級或續期，'}請將
              {pay?.fpsId ? '收據、' : ''}商戶名稱同所選計劃電郵至{' '}
              <a className="underline" href="mailto:support@savetheday.io">support@savetheday.io</a>
              ，我哋確認後會為你開通。
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
