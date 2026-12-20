import { useEffect, useMemo, useState } from 'react';
import { Copy, ExternalLink, Link2, Plus, Sparkles, XCircle } from 'lucide-react';
import * as defaultApi from '../../lib/shotList';
import { ShotChecklist } from './ShotChecklist';

const sortByTime = (a, b) => String(a.startTime || '').localeCompare(String(b.startTime || ''));

/**
 * 攝影清單: the couple's must-have shots beside the Big Day rundown.
 * Each shot can point at a rundown slot, is ticked on the day, and is
 * shared with the photographer or a helper through a no-login link.
 */
export function ShotListTab({ ownerUid, eventId, rundown = [], showToast, api = defaultApi }) {
  const who = useMemo(() => ({ ownerUid, eventId }), [ownerUid, eventId]);
  const [state, setState] = useState({ status: 'loading', shots: [], linkToken: null });
  const [busyId, setBusyId] = useState('');
  const [form, setForm] = useState({ title: '', rundownId: '', note: '' });

  const slots = useMemo(() => [...rundown].filter((r) => r?.id && r.title).sort(sortByTime), [rundown]);
  const slotsById = useMemo(() => Object.fromEntries(slots.map((r) => [r.id, r])), [slots]);

  useEffect(() => {
    if (!ownerUid || !eventId) return undefined;
    let live = true;
    api.getShotList(who)
      .then((d) => live && setState({ status: 'ready', shots: d.shots, linkToken: d.linkToken }))
      .catch(() => live && setState((s) => ({ ...s, status: 'error' })));
    return () => { live = false; };
  }, [api, who, ownerUid, eventId]);

  const setShots = (shots) => setState((s) => ({ ...s, shots }));

  async function save(next, okText) {
    const before = state.shots;
    setShots(next);
    try {
      setShots(await api.saveShotList({ ...who, shots: next }));
      if (okText) showToast?.(okText);
    } catch {
      setShots(before);
      showToast?.('❌ 未能儲存，請再試');
    }
  }

  async function toggle(shot) {
    setBusyId(shot.id);
    setShots(state.shots.map((s) => (s.id === shot.id ? { ...s, done: !shot.done } : s)));
    try {
      setShots(await api.tickShot(who, shot.id, !shot.done));
    } catch {
      setShots(state.shots);
      showToast?.('❌ 未能更新，請再試');
    } finally {
      setBusyId('');
    }
  }

  function add(e) {
    e.preventDefault();
    const title = form.title.trim();
    if (!title) return;
    save([...state.shots, { id: api.newShotId(), title, note: form.note.trim(), rundownId: form.rundownId, done: false }], '已加入');
    setForm({ title: '', rundownId: '', note: '' });
  }

  async function link(action) {
    if (action === 'revoke' && !window.confirm('取消之後，攝影師手上條連結會即刻用唔到。確定？')) return;
    try {
      const token = await api.setShotListLink({ ...who, action });
      setState((s) => ({ ...s, linkToken: token }));
      showToast?.(action === 'revoke' ? '已取消分享連結' : '分享連結已準備好');
    } catch {
      showToast?.('❌ 未能更新分享連結，請再試');
    }
  }

  const url = api.shotListUrl(state.linkToken);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); showToast?.('已複製連結'); } catch { showToast?.(url); }
  };
  const btn = 'inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50';

  if (state.status === 'loading') return <p className="py-10 text-center text-slate-400">載入緊…</p>;
  if (state.status === 'error') return <p className="py-10 text-center text-rose-600">未能載入攝影清單，請重新整理再試。</p>;

  return (
    <div className="space-y-6" data-testid="shot-list-tab">
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 font-bold text-slate-800">
          <Link2 className="h-5 w-5 text-rose-500" aria-hidden="true" /> 分享畀攝影師／兄弟姊妹
        </h3>
        <p className="mt-1 text-sm text-slate-500">佢哋用條連結睇清單同剔，唔使登入，但唔可以改內容。</p>
        {state.linkToken ? (
          <>
            <p className="mt-3 break-all rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600" data-testid="shot-link-url">{url}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={copy} className={`${btn} bg-slate-900 text-white`}><Copy className="h-4 w-4" aria-hidden="true" /> 複製連結</button>
              <a href={url} target="_blank" rel="noreferrer" className={`${btn} border border-slate-300 text-slate-700`}><ExternalLink className="h-4 w-4" aria-hidden="true" /> 開嚟睇</a>
              <button type="button" onClick={() => link('revoke')} className={`${btn} text-rose-700`}><XCircle className="h-4 w-4" aria-hidden="true" /> 取消連結</button>
            </div>
          </>
        ) : (
          <button type="button" onClick={() => link('create')} className={`${btn} mt-3 bg-rose-600 text-white hover:bg-rose-700`}><Link2 className="h-4 w-4" aria-hidden="true" /> 開分享連結</button>
        )}
      </section>

      {state.shots.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <p className="font-bold text-slate-700">未有攝影清單</p>
          <p className="mt-1 text-sm text-slate-500">由常見鏡頭開始，之後自己加減。</p>
          <button type="button" onClick={() => save(api.templateShots(), '已加入常見鏡頭')} className={`${btn} mx-auto mt-4 bg-slate-900 text-white`}>
            <Sparkles className="h-4 w-4" aria-hidden="true" /> 用常見鏡頭開始
          </button>
        </section>
      ) : (
        <ShotChecklist
          shots={state.shots}
          slotsById={slotsById}
          busyId={busyId}
          onToggle={toggle}
          onDelete={(shot) => save(state.shots.filter((s) => s.id !== shot.id), '已刪除')}
        />
      )}

      <form onSubmit={add} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3" aria-label="加鏡頭">
        <h3 className="font-bold text-slate-800">加鏡頭</h3>
        <label className="block text-sm font-bold text-slate-600">
          鏡頭
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={80} placeholder="例如：外婆同新娘合照" className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 px-3 font-normal" />
        </label>
        <label className="block text-sm font-bold text-slate-600">
          連去大日流程（可選）
          <select value={form.rundownId} onChange={(e) => setForm({ ...form, rundownId: e.target.value })} className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 px-3 font-normal">
            <option value="">唔連</option>
            {slots.map((r) => <option key={r.id} value={r.id}>{[r.startTime, r.title].filter(Boolean).join(' ')}</option>)}
          </select>
        </label>
        <label className="block text-sm font-bold text-slate-600">
          備註（可選）
          <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={200} placeholder="例如：要影到戒指特寫" className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 px-3 font-normal" />
        </label>
        <button type="submit" disabled={!form.title.trim()} className={`${btn} bg-rose-600 text-white hover:bg-rose-700`}><Plus className="h-4 w-4" aria-hidden="true" /> 加入</button>
      </form>
    </div>
  );
}
