import { useRef, useState } from 'react';
import { Camera, Loader2, X } from 'lucide-react';
import { rundownSlotLabel, rundownSlotOptions, shrinkSupplyPhoto } from '../../lib/supplyItems';

/**
 * Place (邊個篋), rundown slot and photo for a 物資 item. Shared by the
 * add and edit forms. `value` holds { location, rundownId, photo }.
 */
export function SupplyExtraFields({ value, onChange, rundown = [], idPrefix }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const slots = rundownSlotOptions(rundown);
  const linkedMissing = value.rundownId && !slots.some((s) => s.id === value.rundownId);

  async function pick(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      onChange({ photo: await shrinkSupplyPhoto(file) });
    } catch {
      setError('呢張相用唔到，請試另一張（JPG / PNG）。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="col-span-12 grid grid-cols-1 md:grid-cols-2 gap-3">
      <label className="block text-xs font-bold text-slate-600">
        放喺邊／邊個篋
        <input
          type="text"
          maxLength={60}
          placeholder="例：紅色行李篋、姊妹 A 手袋"
          value={value.location}
          onChange={(e) => onChange({ location: e.target.value })}
          className="mt-1 w-full p-2 rounded-lg border border-slate-300 text-sm font-normal placeholder:text-slate-500"
        />
      </label>
      <label className="block text-xs font-bold text-slate-600">
        用喺流程邊一項
        <select
          value={value.rundownId || ''}
          onChange={(e) => onChange({ rundownId: e.target.value || null })}
          className="mt-1 w-full p-2 rounded-lg border border-slate-300 text-sm font-normal bg-white"
        >
          <option value="">唔連結</option>
          {linkedMissing && <option value={value.rundownId}>（流程項目已刪除）</option>}
          {slots.map((entry) => (
            <option key={entry.id} value={entry.id}>{rundownSlotLabel(entry)}</option>
          ))}
        </select>
      </label>
      <div className="md:col-span-2 flex flex-wrap items-center gap-3">
        {value.photo && (
          <span className="relative">
            <img src={value.photo} alt="物資相片" className="w-16 h-16 rounded-lg object-cover border border-slate-200" />
            <button
              type="button"
              onClick={() => onChange({ photo: null })}
              aria-label="移除相片"
              className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-white border border-slate-300 flex items-center justify-center text-slate-600 hover:bg-slate-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
        )}
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
          {value.photo ? '換相' : '加相片'}
        </button>
        <input
          ref={fileRef}
          id={idPrefix ? `${idPrefix}-photo` : undefined}
          type="file"
          accept="image/*"
          onChange={pick}
          className="hidden"
          data-testid="supply-photo-input"
        />
        {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
      </div>
    </div>
  );
}

/** Small photo on a 物資 row; tap to see it bigger. */
export function SupplyPhotoThumb({ src, label }) {
  const [open, setOpen] = useState(false);
  if (!src) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`睇大「${label}」嘅相`}
        className="shrink-0 w-12 h-12 rounded-lg overflow-hidden border border-slate-200"
      >
        <img src={src} alt="" className="w-full h-full object-cover" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={label}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <img src={src} alt={label} className="max-w-full max-h-[80vh] rounded-xl bg-white" />
        </div>
      )}
    </>
  );
}
