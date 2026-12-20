import { useEffect, useState } from 'react';
import { callFirebaseFn } from '../../lib/firebaseFn';
import { isAndroidApp } from '../../lib/nativeShell';

// Shown on the couple's photo page once guest-photo deletion is
// within 60 days. The rules and dates come from the server
// (functions/src/photoRetention.ts); this only displays them.
export const SHOW_WITHIN_DAYS = 60;

export function PhotoRetentionBanner({ ownerUid, eventId, onUpgrade, onShowToast, callFn = callFirebaseFn }) {
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setInfo(null);
    if (!ownerUid || !eventId) return undefined;
    callFn('getPhotoRetention', { ownerUid, eventId })
      .then((res) => { if (!cancelled) setInfo(res?.result ?? res?.data ?? null); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [ownerUid, eventId, callFn]);

  if (!info || info.daysLeft === null || info.daysLeft === undefined) return null;
  if (!['kept', 'notice', 'due'].includes(info.status)) return null;
  if (info.daysLeft > SHOW_WITHIN_DAYS) return null;

  const extend = async () => {
    setBusy(true);
    try {
      const res = await callFn('extendPhotoRetention', { ownerUid, eventId });
      const next = res?.result ?? res?.data ?? null;
      if (next) setInfo(next);
      onShowToast?.(`✅ 已延長保存，新刪除日期：${next?.deleteDate ?? ''}`);
    } catch (err) {
      onShowToast?.(`❌ ${err?.message || '延長失敗，請稍後再試'}`);
    } finally {
      setBusy(false);
    }
  };

  const canBuy = !isAndroidApp() && typeof onUpgrade === 'function';

  return (
    <div role="status" className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
      <p className="font-bold">
        賓客相片會喺 {info.deleteDate} 自動刪除（仲有 {info.daysLeft} 日）
      </p>
      <p className="mt-1 text-sm">
        請喺呢個日子之前下載你想保留嘅相片。你自己上載嘅婚紗相、故事、相簿同音樂唔受影響。
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {info.canExtend && (
          <button
            type="button"
            onClick={extend}
            disabled={busy}
            className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-60"
          >
            {busy ? '處理緊…' : '免費延長 12 個月（只限一次）'}
          </button>
        )}
        {canBuy && (
          <button
            type="button"
            onClick={onUpgrade}
            className="rounded-xl border border-amber-300 bg-white px-4 py-2 text-sm font-bold text-amber-900 hover:bg-amber-100"
          >
            永久存檔
          </button>
        )}
      </div>
    </div>
  );
}
