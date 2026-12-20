import { useCallback, useEffect, useMemo, useState } from 'react';
import { Camera } from 'lucide-react';
import * as defaultApi from '../lib/shotList';
import { ShotChecklist } from '../components/shots/ShotChecklist';

const REFRESH_MS = 30_000;

/**
 * Photographer / helper view of the couple's shot list, opened from a
 * share link (?shot-list=<token>) with no login. They can tick items,
 * not edit them. Picks up the couple's changes every 30 seconds.
 */
export default function ShotListPage({ token, api = defaultApi }) {
  const who = useMemo(() => ({ token }), [token]);
  const [state, setState] = useState({ status: 'loading', title: '', shots: [], slots: [] });
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await api.getShotList(who);
      setState({ status: 'ready', title: d.title, shots: d.shots, slots: d.slots });
    } catch (err) {
      if (err?.code === 'functions/not-found' || err?.code === 'not-found') setState((s) => ({ ...s, status: 'gone' }));
      else setState((s) => (s.status === 'loading' ? { ...s, status: 'offline' } : s));
    }
  }, [api, who]);

  useEffect(() => {
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  const slotsById = useMemo(() => Object.fromEntries(state.slots.map((s) => [s.id, s])), [state.slots]);

  async function toggle(shot) {
    setBusyId(shot.id);
    const before = state.shots;
    setState((s) => ({ ...s, shots: s.shots.map((x) => (x.id === shot.id ? { ...x, done: !shot.done } : x)) }));
    try {
      const shots = await api.tickShot(who, shot.id, !shot.done);
      setState((s) => ({ ...s, shots }));
    } catch {
      setState((s) => ({ ...s, shots: before }));
    } finally {
      setBusyId('');
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6" data-testid="shot-list-page">
      <div className="mx-auto max-w-xl">
        <header className="mb-5">
          <p className="flex items-center gap-2 text-sm font-bold text-rose-600"><Camera className="h-4 w-4" aria-hidden="true" /> 攝影清單</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{state.title || 'Save The Day'}</h1>
          {state.status === 'ready' && <p className="mt-1 text-sm text-slate-500">影完撳一下剔。新人改咗清單，呢度會自動更新。</p>}
        </header>
        {state.status === 'loading' && <p className="py-10 text-center text-slate-400">載入緊…</p>}
        {state.status === 'gone' && (
          <p className="rounded-2xl bg-white p-6 text-center text-slate-600">呢條連結已經取消，請問新人攞過一條新連結。</p>
        )}
        {state.status === 'offline' && (
          <p className="rounded-2xl bg-white p-6 text-center text-slate-600">連線中斷，會自動再試。</p>
        )}
        {state.status === 'ready' && (state.shots.length
          ? <ShotChecklist shots={state.shots} slotsById={slotsById} busyId={busyId} onToggle={toggle} />
          : <p className="rounded-2xl bg-white p-6 text-center text-slate-500">新人仲未加鏡頭。</p>)}
      </div>
    </main>
  );
}
