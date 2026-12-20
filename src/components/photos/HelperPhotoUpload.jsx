import { useRef, useState } from 'react';
import { ImagePlus, Loader2 } from 'lucide-react';
import { uploadHelperPhoto } from '../../lib/helperPhotoUpload';
import { STORAGE_QUOTA_EXCEEDED, STORAGE_FULL_MESSAGE } from '../../lib/uploadToNas';

/**
 * Upload card for a helper with 上傳相片. Photos go straight to the
 * couple's photo wall. Several files upload one after another.
 */
export function HelperPhotoUpload({ ownerUid, eventId, user, onShowToast, upload = uploadHelperPhoto }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null); // { done, total, pct }

  async function onPick(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length || busy || !ownerUid || !eventId || !user) return;
    setBusy(true);
    let ok = 0;
    try {
      for (let i = 0; i < files.length; i += 1) {
        setProgress({ done: i, total: files.length, pct: 0 });
        try {
          await upload({
            file: files[i],
            ownerUid,
            eventId,
            user,
            onProgress: (pct) => setProgress({ done: i, total: files.length, pct }),
          });
          ok += 1;
        } catch (err) {
          if (err?.code === STORAGE_QUOTA_EXCEEDED) {
            onShowToast?.(`❌ ${STORAGE_FULL_MESSAGE}`);
            break;
          }
          onShowToast?.(`❌ ${files[i].name}：${err?.message || '上載失敗，請再試'}`);
        }
      }
      if (ok) onShowToast?.(`📸 已上載 ${ok} 張相，新人相片牆會見到`);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 mb-4" data-testid="helper-photo-upload">
      <h3 className="font-bold text-slate-800">上傳相片畀新人</h3>
      <p className="text-sm text-slate-500 mt-1">相片會即刻去到新人嘅相片牆，可以一次揀幾張。</p>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label="揀相片上載"
        onChange={onPick}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-slate-900 px-5 text-sm font-bold text-white disabled:opacity-60"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="w-4 h-4" aria-hidden="true" />}
        {busy && progress
          ? `上載緊 ${progress.done + 1} / ${progress.total}（${Math.round(progress.pct || 0)}%）`
          : '揀相片上載'}
      </button>
    </section>
  );
}
