import { useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';
import { useGuestExperience } from '../hooks/useGuestExperience';
import { rsvpDeadlineDay } from '../lib/rsvp';
import { DatePart, isoFromParts, partsFromIso } from './EventDateEditor';

const EMPTY = { enabled: false, year: '', month: '', day: '', meals: '', allowNote: true, askCeremony: false };

function fromConfig(rsvp) {
  if (!rsvp) return EMPTY;
  return {
    enabled: rsvp.enabled === true,
    ...partsFromIso(rsvpDeadlineDay(rsvp.deadlineAt)),
    meals: (rsvp.mealOptions || []).join('\n'),
    allowNote: rsvp.allowNote === true,
    askCeremony: rsvp.askCeremony === true,
  };
}

/** Couple setting: online replies on/off, deadline and meal options. */
export function RsvpSettings({ currentUser, eventId, onToast }) {
  const ownerUid = currentUser?.uid;
  const { data, loading, error } = useGuestExperience({
    enabled: Boolean(ownerUid && eventId),
    ownerUid,
    eventId,
  });
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const stored = data?.rsvp;

  useEffect(() => { setForm(fromConfig(stored)); }, [stored]);

  const set = (patch) => setForm((prev) => ({ ...prev, ...patch }));
  const digits = (key, max) => (e) => set({ [key]: e.target.value.replace(/\D/g, '').slice(0, max) });
  const deadlineDate = isoFromParts(form.year, form.month, form.day);

  async function save(event) {
    event.preventDefault();
    if (busy || deadlineDate === null) return;
    setBusy(true);
    try {
      await httpsCallable(functions, 'saveRsvpSettings')({
        ownerUid,
        eventId,
        enabled: form.enabled,
        deadlineDate,
        mealOptions: form.meals.split(/[\n,，、]/).map((m) => m.trim()).filter(Boolean),
        allowNote: form.allowNote,
        askCeremony: form.askCeremony,
      });
      onToast?.(form.enabled ? '✅ 已開放賓客網上回覆' : '✅ 已儲存，網上回覆而家係關閉');
    } catch {
      onToast?.('❌ RSVP 設定未能儲存，請稍後再試');
    } finally {
      setBusy(false);
    }
  }

  const past = deadlineDate && Date.parse(`${deadlineDate}T23:59:59.999+08:00`) < Date.now();

  return (
    <section className="mb-6 rounded-xl border border-slate-200 p-4" data-testid="rsvp-settings">
      <form onSubmit={save} className="space-y-4">
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-1"
            checked={form.enabled}
            onChange={(e) => set({ enabled: e.target.checked })}
          />
          <span>
            <span className="block font-bold text-slate-800">開放賓客網上回覆（RSVP）</span>
            <span className="block text-sm text-slate-600 mt-1">
              賓客用自己嘅專屬連結打開電子喜帖，就可以回覆出席同人數。人數唔會多過你喺嘉賓名單填嘅人數。
            </span>
          </span>
        </label>

        <div>
          <p className="text-sm font-bold text-slate-700 mb-2" id="rsvp-deadline-label">回覆截止日期（選填）</p>
          <div role="group" aria-labelledby="rsvp-deadline-label" className="flex items-center gap-1.5">
            <DatePart label="年" value={form.year} maxLength={4} placeholder="yyyy" width="w-20" onChange={digits('year', 4)} />
            <DatePart label="月" value={form.month} maxLength={2} placeholder="mm" width="w-16" onChange={digits('month', 2)} />
            <DatePart label="日" value={form.day} maxLength={2} placeholder="dd" width="w-16" onChange={digits('day', 2)} />
          </div>
          <p className={`mt-1 text-xs ${deadlineDate === null || past ? 'text-rose-700' : 'text-slate-600'}`}>
            {deadlineDate === null
              ? '日期唔正確，請用年-月-日。'
              : past
                ? '呢個日期已經過咗，賓客會回覆唔到。'
                : '當日香港時間 23:59 截止，之後賓客改唔到回覆。'}
          </p>
        </div>

        <label className="block">
          <span className="text-sm font-bold text-slate-700">餐飲選擇（選填，每行一款）</span>
          <textarea
            rows={3}
            value={form.meals}
            onChange={(e) => set({ meals: e.target.value })}
            placeholder={'中式晚宴\n素食'}
            className="mt-1 w-full p-2.5 border border-slate-300 rounded-lg text-sm placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-rose-300"
          />
        </label>

        <label className="flex items-center gap-3 text-sm text-slate-700">
          <input type="checkbox" checked={form.allowNote} onChange={(e) => set({ allowNote: e.target.checked })} />
          畀賓客寫備註
        </label>

        <label className="flex items-start gap-3 text-sm text-slate-700">
          <input type="checkbox" className="mt-0.5" checked={form.askCeremony} onChange={(e) => set({ askCeremony: e.target.checked })} />
          <span>
            分開問證婚／儀式同婚宴
            <span className="block text-xs text-slate-600">賓客會分別答兩樣出唔出席；出席人數同餐飲只係問婚宴。</span>
          </span>
        </label>

        {error && <p role="alert" className="text-sm text-rose-700">讀取唔到而家嘅設定，請重新整理頁面。</p>}
        <button
          type="submit"
          disabled={busy || loading || Boolean(error) || deadlineDate === null}
          className="bg-rose-600 text-white text-sm font-bold px-4 py-2 rounded-lg hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed"
        >
          {busy ? '儲存中…' : '儲存 RSVP 設定'}
        </button>
      </form>
    </section>
  );
}
