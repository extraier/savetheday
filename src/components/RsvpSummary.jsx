import { Settings } from 'lucide-react';
import { rsvpDeadlineLabel, rsvpInvitations, rsvpSummary } from '../lib/rsvp';

const CHIP = {
  attending: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  declined: 'bg-slate-100 text-slate-700 border-slate-300',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
};

/** Reply status on a guest row. `entry` comes from rsvpInvitations. */
export function RsvpChip({ entry }) {
  const text = { attending: `出席 ${entry.heads} 位`, declined: '未能出席', pending: '未回覆' }[entry.status];
  return (
    <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded border ${CHIP[entry.status]}`}>
      {text}
    </span>
  );
}

/** Meal choice and note, shown to the couple under the guest's name. */
export function RsvpDetail({ guest }) {
  const ceremony = { attending: '證婚：出席', declined: '證婚：唔出席' }[guest.rsvpCeremonyStatus];
  const parts = [ceremony, guest.rsvpMealChoice, guest.rsvpNote].filter(Boolean);
  if (parts.length === 0) return null;
  return <p className="text-xs text-slate-600 mt-1 whitespace-pre-wrap break-words">{parts.join(' · ')}</p>;
}

export function RsvpSummary({ guests, config, filter, onFilterChange, onOpenSettings }) {
  const { total, groups } = rsvpSummary(guests);
  const enabled = config?.enabled === true;
  if (!enabled && total.replied === 0) {
    if (!onOpenSettings) return null;
    return (
      <div className="mb-6 bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-700">
          <strong>賓客網上回覆（RSVP）未開放。</strong>開咗之後，賓客可以用自己嘅連結回覆出席同人數。
        </p>
        <SettingsButton onClick={onOpenSettings}>開放 RSVP</SettingsButton>
      </div>
    );
  }

  const filters = [
    ['all', `全部 ${total.invitations}`],
    ['pending', `未回覆 ${total.pending}`],
    ['attending', `出席 ${total.replied - total.declined}`],
    ['declined', `未能出席 ${total.declined}`],
  ];
  const deadline = rsvpDeadlineLabel(config?.deadlineAt);
  const ceremonyYes = config?.askCeremony === true
    ? rsvpInvitations(guests).filter((entry) => entry.guest.rsvpCeremonyStatus === 'attending').length
    : null;

  return (
    <section className="mb-6 bg-white rounded-2xl border border-slate-200 p-4" data-testid="rsvp-summary" aria-label="RSVP 回覆統計">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-lg font-black text-slate-800">
            出席人數 {total.heads} 位
          </p>
          <p className="text-sm text-slate-600">
            {total.invitations} 張邀請，已回覆 {total.replied}，未回覆 {total.pending}
            {enabled ? (deadline ? ` · ${deadline} 截止` : '') : ' · 網上回覆已關閉'}
          </p>
          {ceremonyYes !== null && (
            <p className="text-sm text-slate-600">證婚／儀式出席 {ceremonyYes} 張邀請</p>
          )}
        </div>
        {onOpenSettings && <SettingsButton onClick={onOpenSettings}>RSVP 設定</SettingsButton>}
      </div>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="按回覆狀態篩選">
        {filters.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => onFilterChange(key)}
            className={`min-h-9 px-3 rounded-full border text-sm font-bold ${
              filter === key ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <details className="mt-3">
        <summary className="text-sm font-bold text-slate-700 cursor-pointer">按組別睇</summary>
        <table className="mt-2 w-full text-sm">
          <thead>
            <tr className="text-slate-600 border-b border-slate-200">
              <th className="text-left py-1.5 font-bold">組別</th>
              <th className="text-right py-1.5 font-bold">已回覆</th>
              <th className="text-right py-1.5 font-bold">未回覆</th>
              <th className="text-right py-1.5 font-bold">出席人數</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((row) => (
              <tr key={row.group} className="border-b border-slate-100 text-slate-800">
                <td className="py-1.5">{row.group}</td>
                <td className="text-right tabular-nums">{row.replied}</td>
                <td className="text-right tabular-nums">{row.pending}</td>
                <td className="text-right tabular-nums">{row.heads}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

function SettingsButton({ onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-9 px-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-sm font-bold flex items-center gap-1.5 hover:bg-rose-100"
    >
      <Settings className="w-4 h-4" /> {children}
    </button>
  );
}
