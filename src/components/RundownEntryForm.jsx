import { useId, useState } from 'react';
import { HelperPicker } from './HelperPicker';
import { VendorPicker } from './VendorPicker';
import {
  canonicalLocation,
  checkTimeDraft,
  computeEndHHMM,
  findWarnings,
  formatDuration,
  inferGroup,
  timeDraftFrom,
  withEndTime,
  withStartTime,
} from '../lib/rundownPure';

/**
 * The one form behind 加入新流程, 編輯 and 複製. Mount it to open and
 * unmount it to close, so cancelling always discards the draft.
 *
 * Time rule: an end the user set, or that was already saved, is never
 * changed by editing the start.
 */
export function RundownEntryForm({
  mode, // 'new' | 'edit' | 'duplicate'
  initial = null,
  entries = [],
  helpers = [],
  ownerNames,
  people = [],
  vendors = [],
  categories = [],
  onSubmit,
  onCancel,
}) {
  const listId = useId();
  const [time, setTime] = useState(() =>
    timeDraftFrom(
      initial?.startTime || '12:00',
      initial?.durationMin || 30,
      mode === 'edit',
    ),
  );
  const [fields, setFields] = useState(() => ({
    title: initial?.title || '',
    location: initial?.location || '',
    notes: initial?.notes || '',
    cue: initial?.cue || '',
    assignedHelpers: initial?.assignedHelpers || [],
    assignedVendor:
      initial?.assignedVendorUid || initial?.assignedVendorName
        ? { uid: initial.assignedVendorUid || null, name: initial.assignedVendorName || '' }
        : null,
  }));
  // null = not chosen yet: follow the suggestion.
  const [pickedGroup, setPickedGroup] = useState(initial ? initial.group || 'prep' : null);
  const [endFollowed, setEndFollowed] = useState(false);
  const [pending, setPending] = useState(null); // { data, warnings }

  const set = (patch) => {
    setFields((f) => ({ ...f, ...patch }));
    setPending(null);
  };
  const changeTime = (next) => {
    setTime(next);
    setPending(null);
  };

  const group = pickedGroup || inferGroup(time.startTime, fields.title, entries);
  const check = checkTimeDraft(time);
  const canSave = check.ok && fields.title.trim() !== '';
  const keptEnd = computeEndHHMM(time.startTime, time.baseDurationMin);

  const submit = () => {
    if (!canSave) return;
    const { assignedVendor, ...rest } = fields;
    const data = {
      ...rest,
      title: fields.title.trim(),
      location: canonicalLocation(
        fields.location,
        entries.filter((e) => e.id !== initial?.id || mode !== 'edit'),
      ),
      cue: fields.cue.trim(),
      group,
      startTime: time.startTime,
      durationMin: check.durationMin,
      // assignedVendorUid is what the Firestore rule checks; the name
      // is for display (uid is null for a typed placeholder).
      assignedVendorUid: assignedVendor?.uid || null,
      assignedVendorName: assignedVendor?.name || null,
    };
    const warnings = findWarnings(
      { id: mode === 'edit' ? initial.id : '', ...data },
      entries,
      mode === 'edit' ? initial : null,
    );
    if (warnings.length > 0) setPending({ data, warnings });
    else onSubmit(data);
  };

  const locations = Array.from(
    new Map(
      entries
        .map((e) => (e.location || '').trim())
        .filter(Boolean)
        .map((l) => [l.toLowerCase(), l]),
    ).values(),
  );

  const inputCls = 'p-2 rounded-lg border border-slate-300 text-sm';
  return (
    <div
      className="rounded-xl border-2 border-rose-300 p-4 bg-rose-50/30 space-y-3"
      data-testid={`rundown-form-${mode}`}
    >
      {mode === 'duplicate' && (
        <p className="text-sm font-bold text-slate-700">複製流程：改好時間／標題先儲存</p>
      )}
      <div className="grid grid-cols-12 gap-3">
        <input
          type="time"
          aria-label="開始時間"
          value={time.startTime}
          onChange={(e) => {
            const next = withStartTime(time, e.target.value);
            setEndFollowed(next.endTime !== time.endTime || (endFollowed && !next.endTouched));
            changeTime(next);
          }}
          className={`col-span-5 sm:col-span-3 ${inputCls}`}
        />
        <div className="col-span-2 sm:col-span-1 flex items-center justify-center text-slate-400 text-sm">
          →
        </div>
        <input
          type="time"
          aria-label="結束時間"
          value={time.endTime}
          onChange={(e) => {
            setEndFollowed(false);
            changeTime(withEndTime(time, e.target.value));
          }}
          className={`col-span-5 sm:col-span-3 ${inputCls}`}
        />
        <select
          aria-label="分類"
          value={group}
          onChange={(e) => setPickedGroup(e.target.value)}
          className={`col-span-12 sm:col-span-5 bg-white ${inputCls}`}
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
              {!pickedGroup && c.id === group ? '（自動建議）' : ''}
            </option>
          ))}
        </select>

        <div className="col-span-12 text-xs space-y-1" aria-live="polite">
          {check.ok && (
            <p className="text-slate-500">
              時長 {formatDuration(check.durationMin)}
              {endFollowed && !time.endTouched && `（結束時間跟住改做 ${time.endTime}）`}
            </p>
          )}
          {!check.ok && check.reason === 'incomplete' && (
            <p className="text-red-600 font-bold">請填好開始同結束時間</p>
          )}
          {!check.ok && check.reason === 'same' && (
            <p className="text-red-600 font-bold">結束時間要遲過開始時間</p>
          )}
          {!check.ok && check.reason === 'end-before-start' && (
            <p className="text-red-600 font-bold">
              結束時間 {time.endTime} 早過開始時間 {time.startTime}，未可以儲存
            </p>
          )}
          {!check.ok && check.reason !== 'incomplete' && (
            <button
              type="button"
              onClick={() => changeTime(withEndTime(time, keptEnd))}
              className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-bold text-slate-700"
            >
              改為 {keptEnd} 結束（{formatDuration(time.baseDurationMin)}）
            </button>
          )}
          {((!check.ok && check.reason === 'end-before-start') || time.crossesMidnight) && (
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={time.crossesMidnight}
                onChange={(e) => changeTime({ ...time, crossesMidnight: e.target.checked })}
              />
              跨越午夜，第二日先結束
            </label>
          )}
        </div>

        <input
          type="text"
          aria-label="流程標題"
          placeholder="流程標題 (例: 兄弟姊妹集合)"
          value={fields.title}
          onChange={(e) => set({ title: e.target.value })}
          className={`col-span-12 ${inputCls}`}
        />
        <input
          type="text"
          aria-label="地點"
          placeholder="地點 (可選，例: 君悅酒店宴會廳)"
          list={listId}
          value={fields.location}
          onChange={(e) => set({ location: e.target.value })}
          className={`col-span-12 sm:col-span-6 ${inputCls}`}
        />
        <datalist id={listId}>
          {locations.map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
        <input
          type="text"
          aria-label="音樂 / cue"
          placeholder="🎵 音樂 / cue (可選)"
          value={fields.cue}
          onChange={(e) => set({ cue: e.target.value })}
          className={`col-span-12 sm:col-span-6 ${inputCls}`}
        />
        <textarea
          rows="3"
          aria-label="備註"
          placeholder="備註／要事先通知邊個／物資..."
          value={fields.notes}
          onChange={(e) => set({ notes: e.target.value })}
          className={`col-span-12 resize-y ${inputCls}`}
        />
        <p className="col-span-12 -mt-1 text-xs text-slate-500">
          指派咗嘅商戶同有任務權限嘅兄弟姊妹都會睇到備註，私人嘢唔好寫喺度。
        </p>
        <div className="col-span-12 grid grid-cols-1 md:grid-cols-2 gap-3">
          <HelperPicker
            withTasks
            helpers={helpers}
            ownerNames={ownerNames}
            people={people}
            value={fields.assignedHelpers}
            onChange={(ah) => set({ assignedHelpers: ah })}
          />
          <VendorPicker
            vendors={vendors}
            value={fields.assignedVendor}
            onChange={(av) => set({ assignedVendor: av })}
          />
        </div>
      </div>

      {pending ? (
        <div
          role="alertdialog"
          aria-label="儲存前請確認"
          className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 space-y-2"
        >
          <p className="font-bold">儲存前請確認</p>
          <ul className="list-disc pl-5 space-y-1 text-xs">
            {pending.warnings.map((w) => (
              <li key={w.text}>{w.text}</li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => setPending(null)}
              className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
            >
              返去修改
            </button>
            <button
              type="button"
              onClick={() => onSubmit(pending.data)}
              className="px-3 py-1.5 text-sm rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700"
            >
              冇錯，照樣儲存
            </button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100"
          >
            取消
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!canSave}
            className="px-3 py-1.5 text-sm rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed"
          >
            {mode === 'edit' ? '儲存' : '新增'}
          </button>
        </div>
      )}
    </div>
  );
}
