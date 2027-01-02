import { useCallback, useEffect, useState } from 'react';
import { Clock, MapPin, Pencil, Plus } from 'lucide-react';
import * as defaultApi from '../lib/rundownShare';
import { slotTime } from '../lib/rundownShare';
import { computeEndHHMM, computeMinutesBetween } from '../lib/rundownPure';
import { RundownChange } from '../components/RundownChange';

const REFRESH_MS = 60_000;
const STATUS = {
  pending: ['等新人批准', 'bg-amber-100 text-amber-800'],
  approved: ['新人已批准', 'bg-emerald-100 text-emerald-800'],
  declined: ['新人決定唔改', 'bg-slate-200 text-slate-700'],
};
const SEEN = ['新人已睇', 'bg-emerald-100 text-emerald-800'];
const statusOf = (s) => (s.status === 'approved' && Object.keys(s.change).length === 0 ? SEEN : STATUS[s.status]);
const PROBLEM = {
  name: '請填你嘅名，等新人知道係邊個提議。',
  time: '時間唔啱，請再檢查。',
  empty: '未有改動。請改時間、名稱、地點，或者留言。',
  gone: '新人已經刪除咗呢項流程，請重新整理頁面。',
};
const input = 'mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-base font-normal';
const button = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50';

function SuggestForm({ slot, from, onFrom, onSend, onClose }) {
  const isNew = !slot;
  const [form, setForm] = useState({
    title: slot?.title || '',
    start: slot?.startTime || '',
    end: slot?.startTime && slot.durationMin ? computeEndHHMM(slot.startTime, slot.durationMin) : '',
    location: slot?.location || '',
    note: '',
  });
  const [state, setState] = useState({ busy: false, error: '' });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    const change = {};
    if (form.title.trim() && form.title.trim() !== (slot?.title || '')) change.title = form.title.trim();
    if (form.start && form.start !== (slot?.startTime || '')) change.startTime = form.start;
    if (form.location.trim() !== (slot?.location || '')) change.location = form.location.trim();
    if (form.start && form.end) {
      const minutes = computeMinutesBetween(form.start, form.end);
      if (minutes > 0 && minutes !== (slot?.durationMin || 0)) change.durationMin = minutes;
    }
    if (isNew && (!change.title || !change.startTime)) return setState({ busy: false, error: '請填流程名稱同開始時間。' });
    setState({ busy: true, error: '' });
    try {
      await onSend({ entryId: slot?.id || null, from: from.trim(), change, note: form.note });
      return onClose();
    } catch (err) {
      const full = err?.code === 'functions/resource-exhausted' ? '已經有好多建議等緊新人批准，請等佢哋睇完再加。' : '';
      return setState({ busy: false, error: full || PROBLEM[err?.message] || '未能送出，請檢查網絡再試。' });
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-xl bg-slate-50 p-4" aria-label={isNew ? '提議加流程' : `提議修改 ${slot.title}`}>
      <label className="block text-sm font-bold text-slate-600">你嘅名
        <input required value={from} onChange={(e) => onFrom(e.target.value)} maxLength={30} placeholder="例如：攝影師阿明" className={input} />
      </label>
      <label className="block text-sm font-bold text-slate-600">流程名稱
        <input value={form.title} onChange={set('title')} maxLength={120} className={input} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-bold text-slate-600">開始<input type="time" value={form.start} onChange={set('start')} className={input} /></label>
        <label className="block text-sm font-bold text-slate-600">完結<input type="time" value={form.end} onChange={set('end')} className={input} /></label>
      </div>
      <label className="block text-sm font-bold text-slate-600">地點
        <input value={form.location} onChange={set('location')} maxLength={120} className={input} />
      </label>
      <label className="block text-sm font-bold text-slate-600">留言（可以唔填）
        <textarea value={form.note} onChange={set('note')} maxLength={300} rows={2} placeholder="例如：日落前影戶外會靚啲" className={`${input} py-2`} />
      </label>
      {state.error && <p role="alert" className="text-sm font-bold text-rose-700">{state.error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={state.busy} className={`${button} flex-1 bg-rose-600 text-white`}>{state.busy ? '送出緊…' : '送俾新人批准'}</button>
        <button type="button" onClick={onClose} className={`${button} border border-slate-300 bg-white text-slate-700`}>取消</button>
      </div>
    </form>
  );
}

/**
 * The rundown as a vendor or helper sees it from a share link
 * (?rundown-share=<token>), with no login. They can suggest changes;
 * the couple approves before anything moves.
 */
export default function RundownSharePage({ token, api = defaultApi }) {
  const [state, setState] = useState({ status: 'loading', title: '', date: '', name: '', slots: [], suggestions: [] });
  const [open, setOpen] = useState(null); // slot id, 'new' or null
  const [from, setFrom] = useState('');
  const [sent, setSent] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api.viewSharedRundown(token);
      setState({ status: 'ready', ...d });
    } catch (err) {
      if (err?.code === 'functions/not-found') setState((s) => ({ ...s, status: 'gone' }));
      else setState((s) => (s.status === 'loading' ? { ...s, status: 'offline' } : s));
    }
  }, [api, token]);

  useEffect(() => {
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  async function send(data) {
    const suggestions = await api.suggestChange(token, data);
    setState((s) => ({ ...s, suggestions }));
    setSent(true);
  }
  const toggle = (id) => { setSent(false); setOpen((cur) => (cur === id ? null : id)); };
  const mine = [...state.suggestions].sort((a, b) => b.at - a.at);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6" data-testid="rundown-share-page">
      <div className="mx-auto max-w-xl">
        <header className="mb-5">
          <p className="flex items-center gap-2 text-sm font-bold text-rose-600"><Clock className="h-4 w-4" aria-hidden="true" /> 大日流程</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{state.title || 'Save The Day'}</h1>
          {state.status === 'ready' && (
            <p className="mt-1 text-sm text-slate-600">{[state.date, state.name && `分享俾：${state.name}`].filter(Boolean).join('，')}</p>
          )}
          {state.status === 'ready' && <p className="mt-2 text-sm text-slate-600">唔使登入。想改時間或者地點，撳「提議修改」，新人批准之後先會改。</p>}
        </header>

        {state.status === 'loading' && <p className="py-10 text-center text-slate-500">載入緊…</p>}
        {state.status === 'gone' && <p className="rounded-2xl bg-white p-6 text-center text-slate-600">呢條連結已經取消，請問新人攞過一條新連結。</p>}
        {state.status === 'offline' && <p className="rounded-2xl bg-white p-6 text-center text-slate-600">連線中斷，會自動再試。</p>}

        {state.status === 'ready' && (
          <>
            {sent && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800">已經送俾新人，批准咗會喺呢度顯示。</p>}
            {mine.length > 0 && (
              <section className="mb-6" aria-labelledby="mine">
                <h2 id="mine" className="mb-2 font-bold text-slate-800">你哋嘅建議</h2>
                <ul className="space-y-2">
                  {mine.map((s) => (
                    <li key={s.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                      <p className="flex items-start justify-between gap-3">
                        <strong className="text-slate-800">{s.entryId ? s.entryTitle : `加：${s.entryTitle}`}</strong>
                        <span className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold ${statusOf(s)[1]}`}>{statusOf(s)[0]}</span>
                      </p>
                      <RundownChange suggestion={s} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {state.slots.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-slate-500">新人仲未加流程。</p>}
            <ol className="space-y-3">
              {state.slots.map((slot) => (
                <li key={slot.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-sm font-bold tabular-nums text-rose-700">{slotTime(slot) || '時間未定'}</p>
                  <h2 className="break-words text-lg font-bold text-slate-900">{slot.title}</h2>
                  {slot.location && <p className="mt-1 flex items-start gap-1 text-sm text-slate-600"><MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{slot.location}</p>}
                  {slot.cue && <p className="mt-1 text-sm text-slate-600">音樂／提示：{slot.cue}</p>}
                  {slot.notes && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-600">{slot.notes}</p>}
                  {open === slot.id
                    ? <SuggestForm slot={slot} from={from} onFrom={setFrom} onSend={send} onClose={() => setOpen(null)} />
                    : <button type="button" onClick={() => toggle(slot.id)} aria-label={`提議修改 ${slot.title}`} className={`${button} -ml-4 mt-1 text-rose-700`}><Pencil className="h-4 w-4" aria-hidden="true" /> 提議修改</button>}
                </li>
              ))}
            </ol>
            <div className="mt-4">
              {open === 'new'
                ? <SuggestForm slot={null} from={from} onFrom={setFrom} onSend={send} onClose={() => setOpen(null)} />
                : <button type="button" onClick={() => toggle('new')} className={`${button} w-full border-2 border-dashed border-slate-300 bg-white text-slate-700`}><Plus className="h-4 w-4" aria-hidden="true" /> 提議加一項流程</button>}
            </div>
          </>
        )}
        <footer className="mt-8 text-center text-sm text-slate-500">
          <a href="/for-vendors" className="underline underline-offset-4">你係婚禮商戶？睇吓 Save The Day 點幫你接客</a>
        </footer>
      </div>
    </main>
  );
}
