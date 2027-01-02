import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';

const loadStats = async () => (await httpsCallable(functions, 'admin_signupStats')({})).data;
const PERIODS = [['day', '過去 24 小時', '前 24 小時'], ['week', '過去 7 日', '前 7 日'], ['month', '過去 30 日', '前 30 日']];
const KINDS = [['couples', '新人及其他用戶'], ['vendors', '商戶']];
const STATUS = { pending: '等批核', approved: '已批核', active: '已批核', rejected: '未獲批' };
const when = (ms) => new Date(ms).toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

/** 新註冊: counts for a day, a week and a month, and the latest accounts. Admin only. */
export function AdminSignups({ load = loadStats }) {
  const [stats, setStats] = useState(null);
  const [state, setState] = useState('loading');
  const [filter, setFilter] = useState('all');

  const refresh = useCallback(async () => {
    setState('loading');
    try { setStats(await load()); setState('ready'); } catch { setState('error'); }
  }, [load]);
  useEffect(() => { refresh(); }, [refresh]);

  const recent = (stats?.recent || []).filter((r) => filter === 'all' || r.kind === filter);

  return (
    <section className="mb-8 rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="signups-title">
      <div className="flex items-center justify-between gap-3">
        <h2 id="signups-title" className="text-xl font-bold text-slate-900">新註冊</h2>
        <button type="button" onClick={refresh} disabled={state === 'loading'} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-bold text-slate-700 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${state === 'loading' ? 'animate-spin' : ''}`} aria-hidden="true" /> 更新
        </button>
      </div>
      {state === 'error' && <p role="alert" className="mt-3 text-sm font-bold text-rose-700">載入唔到註冊數字，請再撳「更新」。</p>}
      {!stats && state === 'loading' && <p className="mt-3 text-sm text-slate-500">計緊…</p>}
      {stats && (
        <>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[30rem] text-left text-sm">
              <thead className="text-slate-500">
                <tr><th className="py-2 pr-4 font-bold" scope="col">類別</th>{PERIODS.map(([key, label]) => <th key={key} className="py-2 pr-4 font-bold" scope="col">{label}</th>)}<th className="py-2 font-bold" scope="col">總數</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {KINDS.map(([kind, label]) => (
                  <tr key={kind}>
                    <th scope="row" className="py-3 pr-4 font-bold text-slate-800">{label}</th>
                    {PERIODS.map(([key, , before]) => (
                      <td key={key} className="py-3 pr-4 tabular-nums">
                        <span className="text-2xl font-bold text-slate-900">{stats[kind][key].now}</span>
                        <span className="block text-xs text-slate-500">{before}：{stats[kind][key].before}</span>
                      </td>
                    ))}
                    <td className="py-3 text-2xl font-bold tabular-nums text-slate-900">{stats[kind].total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!stats.complete && <p className="mt-2 text-sm text-amber-800">帳戶太多，只計咗首 20,000 個。</p>}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-slate-800">最近註冊</h3>
            <label className="text-sm text-slate-600">顯示
              <select value={filter} onChange={(e) => setFilter(e.target.value)} className="ml-2 min-h-[44px] rounded-lg border border-slate-300 bg-white px-3">
                <option value="all">全部</option><option value="couple">新人及其他用戶</option><option value="vendor">商戶</option>
              </select>
            </label>
          </div>
          {recent.length === 0 ? <p className="mt-2 text-sm text-slate-500">最近 30 個註冊入面冇呢個類別。</p> : (
            <ul className="mt-2 max-h-80 divide-y divide-slate-100 overflow-y-auto">
              {recent.map((r) => (
                <li key={r.uid} className="flex items-start justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="break-words font-bold text-slate-800">{r.name || r.email || '未填名'}</p>
                    <p className="break-all text-slate-500">{r.kind === 'vendor' ? `商戶${STATUS[r.status] ? `，${STATUS[r.status]}` : ''}` : '用戶'}{r.name && r.email ? `，${r.email}` : ''}</p>
                  </div>
                  <time className="shrink-0 tabular-nums text-slate-500" dateTime={new Date(r.at).toISOString()}>{when(r.at)}</time>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-slate-500">商戶由申請或者認領檔案嗰日起計。冇登記嘅賓客同我哋匯入嘅商戶資料唔計。</p>
        </>
      )}
    </section>
  );
}
