import { useState } from 'react';
import { Copy, ExternalLink, MonitorPlay, XCircle } from 'lucide-react';
import { VENUE_THEMES, setVenueLink, venueUrl } from '../../lib/venueLink';

/**
 * Couple card for the venue screen link. Opening the link on the
 * venue computer shows guest photos and messages full screen with no
 * login. Making a new link or cancelling kills the old one.
 */
export function VenueLinkCard({ ownerUid, eventId, initialToken = null, initialTheme = 'classic', onShowToast }) {
  const [token, setToken] = useState(initialToken);
  const [theme, setTheme] = useState(initialTheme || 'classic');
  const [busy, setBusy] = useState(false);
  const url = venueUrl(token);

  async function run(action) {
    if (!ownerUid || !eventId || busy) return;
    if (action === 'revoke' && !window.confirm('取消之後，場地部電腦會即刻停止播放。確定？')) return;
    setBusy(true);
    try {
      const next = await setVenueLink({ ownerUid, eventId, action, theme });
      setToken(next);
      onShowToast?.(action === 'revoke' ? '已取消投影連結' : '投影連結已準備好');
    } catch {
      onShowToast?.('❌ 未能更新投影連結，請再試');
    } finally {
      setBusy(false);
    }
  }

  async function pickTheme(id) {
    if (id === theme || busy) return;
    const before = theme;
    setTheme(id);
    if (!token) return; // saved when the link is made
    setBusy(true);
    try {
      await setVenueLink({ ownerUid, eventId, action: 'theme', theme: id });
      onShowToast?.('已換顏色，大螢幕 20 秒內會轉');
    } catch {
      setTheme(before);
      onShowToast?.('❌ 未能換顏色，請再試');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      onShowToast?.('已複製投影連結');
    } catch {
      onShowToast?.(url);
    }
  }

  const btn = 'inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50';

  return (
    <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 mb-8" data-testid="venue-link-card">
      <h3 className="font-bold text-slate-800 flex items-center gap-2">
        <MonitorPlay className="w-5 h-5 text-rose-500" aria-hidden="true" /> 場地大螢幕
      </h3>
      <p className="text-sm text-slate-500 mt-1">
        喺場地部電腦開呢條連結，全螢幕輪流播嘉賓相片同心意，唔使登入。你喺下面隱藏咗嘅相同心意唔會出。
      </p>
      <fieldset className="mt-3">
        <legend className="text-xs font-bold text-slate-600">大螢幕顏色</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {VENUE_THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => pickTheme(t.id)}
              disabled={busy}
              aria-pressed={theme === t.id}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 text-sm font-bold disabled:opacity-60 ${theme === t.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'}`}
            >
              <span className="h-4 w-4 rounded-full border border-black/10" style={{ background: t.swatch }} aria-hidden="true" />
              {t.label}
            </button>
          ))}
        </div>
      </fieldset>
      {token ? (
        <>
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 break-all" data-testid="venue-url">{url}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={copy} className={`${btn} bg-slate-900 text-white`}>
              <Copy className="w-4 h-4" aria-hidden="true" /> 複製連結
            </button>
            <a href={url} target="_blank" rel="noreferrer" className={`${btn} border border-slate-300 text-slate-700`}>
              <ExternalLink className="w-4 h-4" aria-hidden="true" /> 開嚟睇
            </a>
            <button type="button" onClick={() => run('revoke')} disabled={busy} className={`${btn} text-rose-700`}>
              <XCircle className="w-4 h-4" aria-hidden="true" /> 取消連結
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">連結外洩？撳「取消連結」再開過一條。</p>
        </>
      ) : (
        <button type="button" onClick={() => run('create')} disabled={busy || !eventId} className={`${btn} mt-3 bg-rose-600 text-white hover:bg-rose-700`}>
          <MonitorPlay className="w-4 h-4" aria-hidden="true" /> {busy ? '準備緊…' : '開投影連結'}
        </button>
      )}
    </section>
  );
}
