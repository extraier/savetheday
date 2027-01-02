import { useEffect, useMemo, useState } from 'react';
import { Copy, Link2, XCircle } from 'lucide-react';
import { useUiLang } from '../lib/uiLang';
import * as defaultApi from '../lib/rundownShare';
import { RundownChange } from './RundownChange';

const REFRESH_MS = 60_000;
const btn = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50';

/**
 * 分享流程: one no-login link per vendor, and their suggestions waiting
 * for the couple. Waiting suggestions always show; links sit behind a button.
 */
export function RundownSharePanel({ ownerUid, eventId, showToast, api = defaultApi }) {
  const { t: tx } = useUiLang();
  const who = useMemo(() => ({ ownerUid, eventId }), [ownerUid, eventId]);
  const [state, setState] = useState({ status: 'loading', links: [], suggestions: [] });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', showNotes: false });
  const [busy, setBusy] = useState('');
  const [conflict, setConflict] = useState('');

  useEffect(() => {
    let live = true;
    const load = () => api.getRundownShare(who)
      .then((d) => live && setState({ status: 'ready', ...d }))
      // A failed refresh keeps what is on screen.
      .catch(() => live && setState((s) => (s.status === 'ready' ? s : { ...s, status: 'error' })));
    const refresh = () => { if (document.visibilityState === 'visible') load(); };
    load();
    const id = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => { live = false; clearInterval(id); document.removeEventListener('visibilitychange', refresh); };
  }, [api, who]);

  async function run(key, work, failed) {
    setBusy(key);
    try { await work(); } catch (err) { showToast?.(failed(err)); } finally { setBusy(''); }
  }
  const tryAgain = () => tx('❌ 未能更新，請再試', '❌ Could not update, try again');

  const create = (e) => {
    e.preventDefault();
    return run('create', async () => {
      const links = await api.createShareLink(who, { name: form.name.trim(), showNotes: form.showNotes });
      setState((s) => ({ ...s, links }));
      setForm({ name: '', showNotes: false });
      showToast?.(tx('連結已準備好，可以複製傳俾對方', 'Link ready to copy and send'));
    }, (err) => (err?.code === 'functions/resource-exhausted' ? tx('最多 10 條連結，請先取消唔用嘅', 'Up to 10 links. Revoke one first.') : tryAgain()));
  };
  const revoke = (link) => {
    if (!window.confirm(tx(`取消之後，「${link.name}」手上條連結會即刻用唔到。確定？`, `"${link.name}" will lose access right away. Continue?`))) return undefined;
    return run(link.id, async () => {
      const links = await api.revokeShareLink(who, link.id);
      setState((s) => ({ ...s, links }));
    }, tryAgain);
  };
  const copy = async (link) => {
    const url = api.rundownShareUrl(link.token);
    try { await navigator.clipboard.writeText(url); showToast?.(tx('已複製連結', 'Link copied')); } catch { showToast?.(url); }
  };
  const decide = (s, approve, force = false) => run(s.id, async () => {
    const d = await api.decideSuggestion(who, { id: s.id, approve, force });
    if (d.conflict) return setConflict(s.id);
    setConflict('');
    setState((cur) => ({ ...cur, suggestions: d.suggestions }));
    return showToast?.(approve ? tx('已批准，流程已更新', 'Approved and updated') : tx('已拒絕，流程冇改動', 'Declined, nothing changed'));
  }, (err) => (err?.message === 'gone' ? tx('呢項流程已經刪除，可以拒絕呢個建議', 'That item was deleted. You can decline this suggestion.') : tryAgain()));

  const waiting = state.suggestions.filter((s) => s.status === 'pending');

  return (
    <div className="space-y-3" data-testid="rundown-share-panel">
      {waiting.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4" aria-label={tx('等你批准嘅建議', 'Suggestions waiting for you')}>
          <h3 className="font-bold text-amber-950">{tx(`${waiting.length} 個建議等你批准`, `${waiting.length} suggestions waiting`)}</h3>
          <ul className="mt-3 space-y-3">
            {waiting.map((s) => (
              <li key={s.id} className="rounded-xl bg-white p-4">
                <p className="text-xs text-slate-500">{s.from === s.linkName ? s.from : `${s.from}（${s.linkName}）`}</p>
                <p className="font-bold text-slate-800">{s.entryId ? s.entryTitle : tx(`加：${s.entryTitle}`, `Add: ${s.entryTitle}`)}</p>
                <RundownChange suggestion={s} />
                {conflict === s.id && (
                  <p role="alert" className="mt-2 text-sm font-bold text-amber-800">{tx('對方提議之後，你哋已經改過呢項。仍然要用佢嘅建議？', 'You changed this item after they suggested it. Use their version anyway?')}</p>
                )}
                <div className="mt-3 flex gap-2">
                  <button type="button" disabled={busy !== ''} onClick={() => decide(s, true, conflict === s.id)} className={`${btn} bg-emerald-700 text-white`}>
                    {Object.keys(s.change).length === 0 ? tx('知道', 'Got it') : conflict === s.id ? tx('照樣批准', 'Approve anyway') : tx('批准', 'Approve')}
                  </button>
                  {Object.keys(s.change).length > 0 && (
                    <button type="button" disabled={busy !== ''} onClick={() => decide(s, false)} className={`${btn} border border-slate-300 text-slate-700`}>{tx('唔改', 'Decline')}</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={`${btn} border border-slate-300 bg-white text-slate-700`}>
        <Link2 className="h-4 w-4" aria-hidden="true" /> {tx('分享俾商戶／兄弟姊妹', 'Share with vendors / helpers')}{state.links.length > 0 && ` (${state.links.length})`}
      </button>

      {open && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-600">{tx('對方撳連結就睇到流程，唔使登入。佢哋可以提議修改，你批准先會改。建議每個商戶開一條，方便知道係邊個提議，亦可以逐條取消。', 'They open the link to see the rundown, no sign-in. They can suggest changes and nothing moves until you approve. Make one link per vendor so you know who suggested what.')}</p>
          {state.status === 'error' && <p role="alert" className="mt-3 text-sm font-bold text-rose-700">{tx('未能載入分享連結，請重新整理再試。', 'Could not load links. Refresh and try again.')}</p>}
          {state.links.length > 0 && (
            <ul className="mt-3 divide-y divide-slate-100">
              {state.links.map((link) => (
                <li key={link.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="min-w-0 flex-1 break-words font-bold text-slate-800">{link.name}{link.showNotes && <span className="ml-2 text-xs font-normal text-slate-500">{tx('睇到備註', 'sees notes')}</span>}</span>
                  <button type="button" onClick={() => copy(link)} className={`${btn} bg-slate-900 text-white`}><Copy className="h-4 w-4" aria-hidden="true" /> {tx('複製連結', 'Copy link')}</button>
                  <button type="button" disabled={busy !== ''} onClick={() => revoke(link)} aria-label={tx(`取消「${link.name}」嘅連結`, `Revoke ${link.name}`)} className={`${btn} text-rose-700`}><XCircle className="h-4 w-4" aria-hidden="true" /> {tx('取消', 'Revoke')}</button>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={create} className="mt-4 space-y-2">
            <label className="block text-sm font-bold text-slate-600">{tx('俾邊個？', 'Who is it for?')}
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={30} placeholder={tx('例如：攝影師、化妝師', 'e.g. Photographer')} className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-base font-normal" />
            </label>
            <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={form.showNotes} onChange={(e) => setForm({ ...form, showNotes: e.target.checked })} className="h-5 w-5" />
              {tx('連流程備註都俾對方睇', 'Let them see the notes too')}
            </label>
            <button type="submit" disabled={!form.name.trim() || busy !== ''} className={`${btn} bg-rose-600 text-white`}>{tx('開連結', 'Create link')}</button>
          </form>
        </section>
      )}
    </div>
  );
}
