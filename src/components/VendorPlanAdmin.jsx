// Admin side of merchant plans: the on/off switch, and one merchant's
// plan with recorded payments. Money arrives by FPS or transfer; an admin
// records it here. All writes go through the adminVendorPlan callable.

import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { X } from 'lucide-react';
import { db, appId, functions } from '../lib/firebase';
import { PLAN_LABELS, PLAN_PRICES, TRIAL_ENQUIRIES, lastDay } from '../lib/vendorPlan';

const call = async (data) => (await httpsCallable(functions, 'adminVendorPlan')(data)).data;
const todayHK = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);

export function VendorPlanSwitch({ onState, onChanged }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(
    () =>
      onSnapshot(
        doc(db, `artifacts/${appId}/platform/vendorPlans`),
        (snap) => {
          const next = snap.data() || { open: false };
          setState(next);
          onState(next.open === true);
        },
        () => setError('讀取唔到商戶收費狀態'),
      ),
    [onState],
  );

  const toggle = async () => {
    const open = state?.open === true;
    const question = open
      ? '關閉商戶收費？所有商戶會即時恢復無限制，已記錄嘅付款會保留。'
      : state?.launchedAt
        ? '重新開啟商戶收費？試用期會沿用第一次開啟嘅日期。'
        : '開啟商戶收費？所有已認領嘅商戶由今日起免費用 Pro，試滿 90 日而且收到 3 個查詢先完結。之後認領嘅由認領日起計。';
    if (!window.confirm(question)) return;
    setBusy(true);
    setError('');
    try {
      await call({ action: open ? 'close' : 'open' });
      onChanged();
    } catch (err) {
      setError(err?.message || '更新失敗');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-6 rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center gap-3">
      <div className="flex-1 min-w-[12rem]">
        <div className="font-bold text-slate-800">商戶收費：{state ? (state.open ? '已開啟' : '未開啟') : '讀取中'}</div>
        <div className="text-xs text-slate-500">未開啟時，商戶冇任何限制，亦唔會見到收費資料。</div>
        {error && <div role="alert" className="text-xs text-red-700 mt-1">{error}</div>}
      </div>
      <button
        type="button"
        disabled={!state || busy}
        onClick={toggle}
        className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-sm font-bold text-slate-700 disabled:opacity-50"
      >
        {busy ? '更新中' : state?.open ? '關閉' : '開啟'}
      </button>
    </div>
  );
}

const field = 'mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm bg-white';

export function VendorPlanModal({ vendor, onClose, onSaved }) {
  const uid = vendor.vendorUid;
  const [plan, setPlan] = useState(undefined);
  const [tier, setTier] = useState('pro');
  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState(String(PLAN_PRICES.pro[1]));
  const [receivedOn, setReceivedOn] = useState(todayHK);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Kept until the save succeeds, so a retry cannot record it twice.
  const paymentId = useRef(crypto.randomUUID());

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'vendorPlans', uid),
        (snap) => setPlan(snap.data() || null),
        () => setError('讀取唔到計劃資料'),
      ),
    [uid],
  );

  const pick = (nextTier, nextMonths) => {
    setTier(nextTier);
    setMonths(nextMonths);
    setAmount(String(PLAN_PRICES[nextTier][nextMonths]));
  };

  const run = useCallback(
    async (data) => {
      setBusy(true);
      setError('');
      try {
        const res = await call({ vendorUid: uid, ...data });
        onSaved(res.tier);
        return true;
      } catch (err) {
        setError(err?.message || '儲存失敗');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [uid, onSaved],
  );

  const record = async (e) => {
    e.preventDefault();
    const hkd = Number(amount);
    if (amount.trim() === '' || !Number.isFinite(hkd) || hkd < 0) {
      setError('請輸入實收金額');
      return;
    }
    const ok = await run({
      action: 'record', id: paymentId.current, tier, months, amount: hkd, receivedOn, note,
    });
    if (ok) {
      paymentId.current = crypto.randomUUID();
      setNote('');
    }
  };

  const payments = [...(plan?.payments || [])].sort((a, b) => b.recordedAt - a.recordedAt);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div role="dialog" aria-modal="true" aria-label="商戶計劃" className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-black text-slate-800">{vendor.name || uid}</h2>
          <button type="button" onClick={onClose} aria-label="關閉" className="p-2 -m-1 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-sm text-slate-600 mt-1">
          {plan === undefined
            ? '讀取中'
            : plan
              ? `${PLAN_LABELS[plan.tier]}${plan.status === 'trial' ? '（免費試用）' : ''}${plan.until ? `，至 ${lastDay(plan.until)}` : ''}${plan.status === 'trial' && !plan.until ? `，未定完結日，收到 ${plan.trialEnquiries?.length || 0}/${TRIAL_ENQUIRIES} 個查詢` : ''}${plan.coveredUntil > plan.until ? `；已付款至 ${lastDay(plan.coveredUntil)}` : ''}`
              : '未有計劃資料，記錄付款後會建立。'}
        </p>

        <form onSubmit={record} className="mt-5 grid grid-cols-2 gap-3 text-sm font-bold text-slate-700">
          <label>
            計劃
            <select className={field} value={tier} onChange={(e) => pick(e.target.value, months)}>
              <option value="pro">{PLAN_LABELS.pro}</option>
              <option value="premium">{PLAN_LABELS.premium}</option>
            </select>
          </label>
          <label>
            期限
            <select className={field} value={months} onChange={(e) => pick(tier, Number(e.target.value))}>
              <option value={1}>1 個月</option>
              <option value={12}>1 年</option>
            </select>
          </label>
          <label>
            實收金額（HK$）
            <input className={field} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label>
            收款日期
            <input className={field} type="date" max={todayHK()} value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} />
          </label>
          <label className="col-span-2">
            備註（商戶可以讀到）
            <input className={field} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="例如：FPS 參考編號" />
          </label>
          <p className="col-span-2 text-xs font-normal text-slate-500">
            Pro 會接住現有日數之後開始；Premium 即日開始，未用嘅 Pro 日數會順延。金額填 0 即係免費延長。
          </p>
          <button type="submit" disabled={busy} className="col-span-2 min-h-[44px] rounded-xl bg-slate-900 text-white disabled:opacity-50">
            {busy ? '儲存中' : '標記已付'}
          </button>
        </form>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}

        <h3 className="mt-6 font-bold text-slate-800">付款紀錄</h3>
        {payments.length === 0 ? (
          <p className="text-sm text-slate-500 mt-1">未有紀錄</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {payments.map((p) => (
              <li key={p.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                <span className={p.voided ? 'line-through text-slate-400' : 'text-slate-700'}>
                  {lastDay(p.receivedAt + 1)}　{PLAN_LABELS[p.tier]} {p.months} 個月　HK${p.amount}
                  {p.note ? `（${p.note}）` : ''}
                </span>
                {p.voided ? (
                  <span className="text-xs text-slate-500">已取消</span>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      window.confirm('取消呢筆付款紀錄？商戶計劃會重新計算。') &&
                      run({ action: 'void', paymentId: p.id })
                    }
                    className="min-h-[44px] px-3 text-red-700 font-bold flex-shrink-0"
                  >
                    取消紀錄
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
