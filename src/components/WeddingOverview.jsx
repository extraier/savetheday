import { CalendarClock, Camera, MessageCircle, Send, Upload } from 'lucide-react';
import { useUiLang } from '../lib/uiLang';
import { OVERVIEW_SEGMENTS, ringSegments, weddingOverview } from '../lib/weddingOverview';

const R = 42;
const C = 2 * Math.PI * R;

function RsvpRing({ counts, invitations, label }) {
  const segments = ringSegments(counts, C);
  return (
    <svg viewBox="0 0 100 100" className="w-28 h-28 shrink-0 -rotate-90" role="img" aria-label={label}>
      <circle cx="50" cy="50" r={R} fill="none" stroke="#e2e8f0" strokeWidth="12" />
      {segments.map((s) => (
        <circle
          key={s.key}
          cx="50" cy="50" r={R} fill="none" stroke={s.color} strokeWidth="12"
          strokeDasharray={`${s.length} ${C - s.length}`}
          strokeDashoffset={-s.offset}
        />
      ))}
      <text x="50" y="50" transform="rotate(90 50 50)" textAnchor="middle" dominantBaseline="central"
        fontSize="18" fontWeight="800" fill="#1e293b">{invitations}</text>
    </svg>
  );
}

function Stat({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-2 text-sm text-slate-700">
      <Icon className="w-4 h-4 text-slate-500" aria-hidden="true" />
      <span>{label}</span>
      <strong className="text-slate-900">{value}</strong>
    </div>
  );
}

function Action({ icon: Icon, children, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2 px-3 py-2 text-sm font-bold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
    >
      <Icon className="w-4 h-4" aria-hidden="true" /> {children}
    </button>
  );
}

/**
 * The couple's overview at the top of the wedding home: RSVP ring by
 * invitation, guest messages and photos, and shortcuts to the next jobs.
 */
export function WeddingOverview({ guests, photos, rsvpEnabled, onGo }) {
  const { t: tx, lang } = useUiLang();
  const { counts, invitations, heads, messages, photos: photoCount } = weddingOverview(guests, photos);
  return (
    <section aria-labelledby="wedding-overview-title" className="mb-6 bg-white rounded-2xl border border-slate-200 p-4">
      <h2 id="wedding-overview-title" className="text-base font-black text-slate-800 mb-3">{tx('婚禮總覽', 'Wedding overview')}</h2>
      {invitations === 0 ? (
        <p className="text-sm text-slate-600 mb-3">{tx('未有嘉賓。先加入或者匯入嘉賓名單，呢度就會顯示回覆情況。', 'No guests yet. Add or import your guest list to see replies here.')}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-5 mb-3">
          <RsvpRing counts={counts} invitations={invitations} label={tx('RSVP 回覆比例', 'RSVP replies')} />
          <div className="space-y-1.5">
            <p className="text-xs text-slate-500">{tx(`共 ${invitations} 份邀請`, `${invitations} invitation${invitations === 1 ? '' : 's'}`)}{rsvpEnabled ? '' : tx('（RSVP 未開放）', ' (RSVP not open)')}</p>
            {OVERVIEW_SEGMENTS.map((s) => (
              <p key={s.key} className="flex items-center gap-2 text-sm text-slate-700">
                <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: s.color }} aria-hidden="true" />
                {lang === 'en' ? s.labelEn : s.label} <strong className="text-slate-900">{counts[s.key]}</strong>
              </p>
            ))}
            <p className="text-sm text-slate-700">{tx('出席人數', 'Attending guests')} <strong className="text-slate-900">{heads}</strong>{tx(' 位', '')}</p>
          </div>
          <div className="space-y-1.5">
            <Stat icon={MessageCircle} label={tx('嘉賓留言', 'Guest messages')} value={messages} />
            <Stat icon={Camera} label={tx('相片', 'Photos')} value={photoCount} />
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Action icon={Send} onClick={() => onGo('couple-guests')}>{tx('寄出喜帖', 'Send invitations')}</Action>
        <Action icon={Upload} onClick={() => onGo('couple-guests')}>{tx('匯入嘉賓', 'Import guests')}</Action>
        <Action icon={CalendarClock} onClick={() => onGo('wedding-day')}>{tx('Big Day 流程', 'Big Day rundown')}</Action>
        <Action icon={Camera} onClick={() => onGo('photo-drop')}>{tx('相片牆', 'Photo wall')}</Action>
      </div>
    </section>
  );
}
