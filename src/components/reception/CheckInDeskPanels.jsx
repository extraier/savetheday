import { useState } from 'react';
import { Gift, LayoutGrid, Loader2 } from 'lucide-react';
import { cashGiftCents, tableAttendance } from '../../lib/checkInDesk';

/**
 * Record a cash 人情 for the guest just checked in. Shown only to people
 * allowed to see gift amounts; the server checks the same permission.
 */
export function CashGiftPanel({ guest, onRecord, onClose }) {
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(null);
  const cents = cashGiftCents(amount);

  async function submit(event) {
    event.preventDefault();
    if (busy || cents === null) return;
    setBusy(true);
    setError('');
    try {
      await onRecord(guest.id, cents);
      setSaved(cents / 100);
      setAmount('');
    } catch (err) {
      setError(err?.code === 'functions/permission-denied' ? '你冇權限記錄人情。' : '未能記錄，請再試一次。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mb-6 rounded-2xl border border-rose-200 bg-white p-4 shadow-sm" aria-label="記錄人情">
      <div className="flex items-center justify-between gap-2 mb-2">
        <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
          <Gift className="w-4 h-4 text-rose-500" aria-hidden="true" /> 記錄 {guest.name} 嘅人情（現金）
        </h3>
        <button type="button" onClick={onClose} className="text-sm font-bold text-slate-600 underline">
          {saved !== null ? '完成' : '略過'}
        </button>
      </div>
      <div className="flex gap-2">
        <label className="flex-1">
          <span className="sr-only">金額（港幣）</span>
          <span className="flex items-center rounded-xl border border-slate-300 focus-within:ring-2 focus-within:ring-rose-300">
            <span className="pl-3 text-slate-600 font-bold">$</span>
            <input
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="例如 1000"
              aria-label="金額（港幣）"
              className="w-full p-3 rounded-xl text-base outline-none"
            />
          </span>
        </label>
        <button
          type="submit"
          disabled={busy || cents === null}
          className="px-4 rounded-xl bg-rose-600 text-white font-bold hover:bg-rose-700 disabled:bg-slate-300 flex items-center gap-2"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} 記錄
        </button>
      </div>
      {amount && cents === null && <p className="mt-1 text-xs text-rose-700">請輸入 $1 至 $100,000 嘅整數金額。</p>}
      {saved !== null && <p role="status" className="mt-2 text-sm font-bold text-emerald-700">已記錄 ${saved.toLocaleString('en-HK')}。再輸入會改返做新金額。</p>}
      {error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
    </form>
  );
}

/** Arrived / expected per table, live, to judge when to 開席. */
export function TableAttendancePanel({ guests }) {
  const [open, setOpen] = useState(false);
  const { rows, arrived, expected, percent } = tableAttendance(guests);
  if (expected === 0) return null;
  return (
    <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-labelledby="table-attendance-title">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <h3 id="table-attendance-title" className="text-sm font-black text-slate-800 flex items-center gap-2">
          <LayoutGrid className="w-4 h-4 text-slate-500" aria-hidden="true" /> 每枱出席
        </h3>
        <span className="text-sm font-bold text-slate-700">{arrived}/{expected} 位 · {percent}%</span>
      </button>
      <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
        <div className="h-full bg-emerald-500" style={{ width: `${percent}%` }} />
      </div>
      {open && (
        <ul className="mt-3 grid grid-cols-3 sm:grid-cols-4 gap-2">
          {rows.map((row) => {
            const full = row.arrived >= row.expected;
            return (
              <li
                key={row.table}
                className={`rounded-xl border p-2 text-center ${full ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200'}`}
              >
                <div className="text-xs text-slate-600 truncate">{/^\d+$/.test(row.table) ? `第 ${row.table} 枱` : row.table}</div>
                <div className={`text-base font-black ${full ? 'text-emerald-700' : 'text-slate-800'}`}>
                  {row.arrived}/{row.expected}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
