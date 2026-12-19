import { useState } from 'react';
import { Check, Loader2, Mail, Minus, Plus } from 'lucide-react';
import { rsvpDeadlineLabel, rsvpDeadlineMs, rsvpErrorText } from '../../lib/rsvp';

/**
 * The guest's own attendance reply. `onSubmit` is missing when the
 * couple previews the page: the form shows but cannot be sent.
 */
export function RsvpCard({ guest, config, onSubmit, preview = false }) {
  const invited = Math.min(10, Math.max(1, guest.invitedCount || guest.headCount || 1));
  const maxParty = config?.allowPartySize ? Math.min(config.maxPartySize || 1, invited) : 1;
  const meals = config?.mealOptions || [];

  const [saved, setSaved] = useState(null);
  const current = saved || {
    status: guest.rsvpStatus,
    partySize: guest.rsvpPartySize,
    mealChoice: guest.rsvpMealChoice || '',
    note: guest.rsvpNote || '',
    ceremony: guest.rsvpCeremonyStatus || '',
  };
  const askCeremony = config?.askCeremony === true;
  const hasReply = current.status === 'attending' || current.status === 'declined';

  const [form, setForm] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  if (config?.enabled !== true) return null;

  const deadline = rsvpDeadlineMs(config.deadlineAt);
  const closed = deadline !== null && deadline < Date.now();
  const draft = form || startForm(current, hasReply, maxParty, meals);
  const ready = Boolean(draft.status) && (!askCeremony || Boolean(draft.ceremony));
  const editing = !closed && (form !== null || !hasReply);
  const set = (patch) => setForm({ ...draft, ...patch });

  async function submit(event) {
    event.preventDefault();
    if (!onSubmit || preview || sending || !ready) return;
    setSending(true);
    setError('');
    const reply = {
      status: draft.status,
      partySize: draft.partySize,
      mealChoice: draft.status === 'attending' ? draft.mealChoice : '',
      note: draft.note.trim(),
      ...(askCeremony ? { ceremony: draft.ceremony } : {}),
    };
    try {
      const result = await onSubmit(reply);
      setSaved({ ...reply, partySize: result?.partySize ?? reply.partySize });
      setForm(null);
    } catch (err) {
      setError(rsvpErrorText(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      aria-labelledby="rsvp-title"
      className="p-5 rounded-2xl border-2 border-rose-200 bg-white"
      data-testid="guest-rsvp-card"
    >
      <h4 id="rsvp-title" className="font-bold text-slate-800 flex items-center gap-2">
        <Mail className="w-5 h-5 text-rose-500" /> 出席回覆
      </h4>
      {deadline !== null && (
        <p className="text-sm text-slate-600 mt-1">
          {closed
            ? `回覆已於 ${rsvpDeadlineLabel(deadline)} 截止。`
            : `請於 ${rsvpDeadlineLabel(deadline)} 或之前回覆。`}
        </p>
      )}

      {!editing && (
        <div className="mt-3" data-testid="rsvp-current">
          {hasReply ? (
            <div role="status">
              <p className="text-lg font-black text-slate-800">
                {(askCeremony ? '婚宴：' : '') + (current.status === 'attending' ? `您會出席，共 ${current.partySize || 1} 位` : '您未能出席')}
              </p>
              {askCeremony && current.ceremony && (
                <p className="text-sm text-slate-700 mt-1">證婚／儀式：{current.ceremony === 'attending' ? '會出席' : '未能出席'}</p>
              )}
              {current.status === 'attending' && current.mealChoice && (
                <p className="text-sm text-slate-600 mt-1">餐飲：{current.mealChoice}</p>
              )}
              {current.note && (
                <p className="text-sm text-slate-600 mt-1 whitespace-pre-wrap break-words">備註：{current.note}</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-slate-600">您尚未回覆。</p>
          )}
          {closed ? (
            <p className="text-sm text-slate-600 mt-2">如需更改，請直接聯絡新人。</p>
          ) : (
            <button
              type="button"
              onClick={() => setForm(startForm(current, hasReply, maxParty, meals))}
              className="mt-3 w-full min-h-11 rounded-xl border border-rose-300 text-rose-700 font-bold hover:bg-rose-50"
            >
              更改回覆
            </button>
          )}
        </div>
      )}

      {editing && (
        <form onSubmit={submit} className="mt-4 space-y-4">
          {askCeremony && (
            <fieldset>
              <legend className="text-sm font-bold text-slate-700 mb-2">您會出席證婚／儀式嗎？</legend>
              <div className="grid grid-cols-2 gap-2">
                <Choice name="rsvp-ceremony" checked={draft.ceremony === 'attending'} onChange={() => set({ ceremony: 'attending' })}>
                  會出席
                </Choice>
                <Choice name="rsvp-ceremony" checked={draft.ceremony === 'declined'} onChange={() => set({ ceremony: 'declined' })}>
                  未能出席
                </Choice>
              </div>
            </fieldset>
          )}

          <fieldset>
            <legend className="text-sm font-bold text-slate-700 mb-2">{askCeremony ? '您會出席婚宴嗎？' : '您會出席嗎？'}</legend>
            <div className="grid grid-cols-2 gap-2">
              <Choice name="rsvp-status" checked={draft.status === 'attending'} onChange={() => set({ status: 'attending' })}>
                會出席
              </Choice>
              <Choice name="rsvp-status" checked={draft.status === 'declined'} onChange={() => set({ status: 'declined' })}>
                未能出席
              </Choice>
            </div>
          </fieldset>

          {draft.status === 'attending' && maxParty > 1 && (
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-slate-700" id="rsvp-party">出席人數</p>
                <p className="text-xs text-slate-600 whitespace-nowrap">包括您，最多 {maxParty} 位</p>
              </div>
              <div className="flex items-center gap-1" role="group" aria-labelledby="rsvp-party">
                <Step label="減少一位" disabled={draft.partySize <= 1} onClick={() => set({ partySize: draft.partySize - 1 })}>
                  <Minus className="w-4 h-4" />
                </Step>
                <output className="w-10 text-center text-xl font-black text-slate-800" data-testid="rsvp-party-size">
                  {draft.partySize}
                </output>
                <Step label="增加一位" disabled={draft.partySize >= maxParty} onClick={() => set({ partySize: draft.partySize + 1 })}>
                  <Plus className="w-4 h-4" />
                </Step>
              </div>
            </div>
          )}

          {draft.status === 'attending' && meals.length > 0 && (
            <fieldset>
              <legend className="text-sm font-bold text-slate-700 mb-2">餐飲選擇</legend>
              <div className="grid grid-cols-2 gap-2">
                {meals.map((meal) => (
                  <Choice key={meal} name="rsvp-meal" checked={draft.mealChoice === meal} onChange={() => set({ mealChoice: meal })}>
                    {meal}
                  </Choice>
                ))}
              </div>
              {maxParty > 1 && config.allowNote && (
                <p className="text-xs text-slate-600 mt-2">如同行親友的選擇不同，請於備註註明。</p>
              )}
            </fieldset>
          )}

          {config.allowNote && (
            <label className="block">
              <span className="text-sm font-bold text-slate-700">備註（選填）</span>
              <textarea
                rows={2}
                maxLength={280}
                value={draft.note}
                onChange={(e) => set({ note: e.target.value })}
                placeholder="例如：食物敏感、需要兒童座椅"
                className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-base placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-400"
              />
            </label>
          )}

          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          {preview && (
            <p className="text-sm text-slate-600">預覽模式：呢度唔會送出真正回覆。</p>
          )}

          <div className="flex gap-2">
            {hasReply && (
              <button
                type="button"
                disabled={sending}
                onClick={() => { setForm(null); setError(''); }}
                className="flex-1 min-h-11 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50"
              >
                取消
              </button>
            )}
            <button
              type="submit"
              disabled={preview || !onSubmit || sending || !ready}
              className="flex-1 min-h-11 rounded-xl bg-rose-600 text-white font-bold hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-600 flex items-center justify-center gap-2"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              {sending ? '傳送中…' : '送出回覆'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function startForm(current, hasReply, maxParty, meals) {
  const party = hasReply && current.partySize > 0 ? current.partySize : maxParty;
  return {
    status: hasReply ? current.status : '',
    partySize: Math.min(party, maxParty),
    // A choice the couple has since removed would be refused.
    mealChoice: meals.includes(current.mealChoice) ? current.mealChoice : '',
    note: current.note,
    ceremony: hasReply ? current.ceremony || '' : '',
  };
}

function Choice({ name, checked, onChange, children }) {
  return (
    <label
      className={`min-h-11 px-3 py-2 rounded-xl border-2 font-bold text-sm flex items-center justify-center text-center cursor-pointer focus-within:ring-2 focus-within:ring-rose-400 ${
        checked ? 'border-rose-600 bg-rose-50 text-rose-700' : 'border-slate-200 text-slate-700 hover:border-slate-300'
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      {children}
    </label>
  );
}

function Step({ label, disabled, onClick, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="w-11 h-11 rounded-xl border border-slate-300 text-slate-700 flex items-center justify-center hover:bg-slate-50 disabled:opacity-40"
    >
      {children}
    </button>
  );
}
