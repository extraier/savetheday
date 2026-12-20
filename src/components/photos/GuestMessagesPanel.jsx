import { useMemo, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

const millis = (v) => (typeof v === 'number' ? v : typeof v?.toMillis === 'function' ? v.toMillis() : 0);

export function messagesOf(guests) {
  return (guests || [])
    .filter((g) => typeof g.guestMessage === 'string' && g.guestMessage.trim())
    .map((g) => ({
      id: g.id,
      name: g.name || '嘉賓',
      group: g.group || '',
      text: g.guestMessage.trim(),
      hidden: g.guestMessageHidden === true,
      at: millis(g.guestMessageUpdatedAt),
    }))
    .sort((a, b) => b.at - a.at);
}

/** Couple reads guests' 「給新人的心意」 and can hide any from the venue screen. */
export function GuestMessagesPanel({ guests, onSetHidden, onShowToast }) {
  const messages = useMemo(() => messagesOf(guests), [guests]);
  const [busyId, setBusyId] = useState('');

  async function toggle(m) {
    setBusyId(m.id);
    try {
      await onSetHidden(m.id, !m.hidden);
      onShowToast?.(m.hidden ? '已重新顯示' : '已隱藏，大螢幕唔會再出');
    } catch {
      onShowToast?.('❌ 未能更新，請再試');
    } finally {
      setBusyId('');
    }
  }

  if (messages.length === 0) {
    return <p className="text-center py-10 text-slate-400">暫時未有嘉賓寫心意</p>;
  }

  return (
    <ul className="grid gap-3 md:grid-cols-2" data-testid="guest-messages">
      {messages.map((m) => (
        <li key={m.id} className={`rounded-xl border p-4 ${m.hidden ? 'border-dashed border-slate-300 bg-slate-50' : 'border-slate-200 bg-white'}`}>
          <p className={`whitespace-pre-wrap text-slate-800 ${m.hidden ? 'opacity-50' : ''}`}>{m.text}</p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="text-sm text-slate-500">
              — {m.name}{m.group ? `（${m.group}）` : ''}{m.hidden ? ' · 已隱藏' : ''}
            </span>
            <button
              type="button"
              onClick={() => toggle(m)}
              disabled={busyId === m.id}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-3 text-sm font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
            >
              {m.hidden ? <Eye className="w-4 h-4" aria-hidden="true" /> : <EyeOff className="w-4 h-4" aria-hidden="true" />}
              {m.hidden ? '顯示' : '隱藏'}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
