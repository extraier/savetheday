import { useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { BellRing, Loader2, Send, X } from 'lucide-react';
import { functions } from '../lib/firebase';
import { inviteState, sendInChunks, whatsappText, whatsappUrl } from '../lib/guestMailing';

const call = async (name, data) => (await httpsCallable(functions, name)(data)).data;

const TONE = {
  good: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  info: 'bg-sky-50 text-sky-800 border-sky-200',
  warn: 'bg-amber-50 text-amber-800 border-amber-200',
  bad: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function InviteChip({ guest }) {
  const state = inviteState(guest);
  if (!state) return null;
  return (
    <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded border ${TONE[state.tone]}`}>
      {state.label}{guest.reminderStatus === 'sent' ? ' · 已提醒' : ''}
    </span>
  );
}

const COPY = {
  invitation: {
    title: '寄出電子喜帖',
    none: '冇嘉賓需要寄。有電郵嘅都已經寄過或者打開過。',
    button: (n) => `寄出 ${n} 封電郵`,
  },
  reminder: {
    title: '提醒未回覆嘅嘉賓',
    none: '暫時冇嘉賓需要提醒。',
    button: (n) => `寄出 ${n} 封提醒`,
  },
};
const SKIPPED = {
  noEmail: '位冇電郵，可以用 WhatsApp 發送',
  already: '位已經寄過或者打開過',
  uncertain: '位上次寄出未確定，唔會自動重寄。想重寄就喺嗰位嘉賓嘅 QR Code 視窗寄',
  replied: '位已經回覆',
  notInvited: '位未收過喜帖',
  recent: '位三日內提醒過',
};

/** 一鍵寄出 and 提醒未回覆, each behind a list with the exact count. */
export function GuestMailing({ ownerUid, eventId, rsvpOpen }) {
  const [kind, setKind] = useState(null);
  return (
    <div className="mb-6 flex flex-wrap gap-2" data-testid="guest-mailing">
      <button
        type="button"
        onClick={() => setKind('invitation')}
        className="min-h-11 px-4 rounded-xl bg-rose-600 text-white text-sm font-bold flex items-center gap-2 hover:bg-rose-700"
      >
        <Send className="w-4 h-4" /> 一鍵寄出喜帖
      </button>
      {rsvpOpen && (
        <button
          type="button"
          onClick={() => setKind('reminder')}
          className="min-h-11 px-4 rounded-xl border border-rose-300 bg-white text-rose-700 text-sm font-bold flex items-center gap-2 hover:bg-rose-50"
        >
          <BellRing className="w-4 h-4" /> 提醒未回覆
        </button>
      )}
      {kind && <MailingDialog kind={kind} ownerUid={ownerUid} eventId={eventId} onClose={() => setKind(null)} />}
    </div>
  );
}

function MailingDialog({ kind, ownerUid, eventId, onClose }) {
  const copy = COPY[kind];
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [off, setOff] = useState([]); // guestDocIds the couple unticked
  const [progress, setProgress] = useState(null);
  const [done, setDone] = useState(null);
  const sending = progress !== null && !done;

  useEffect(() => {
    let cancelled = false;
    call('previewGuestEmails', { ownerUid, eventId, kind })
      .then((data) => { if (!cancelled) setPlan(data); })
      .catch(() => { if (!cancelled) setError('讀取唔到名單，請稍後再試。'); });
    return () => { cancelled = true; };
  }, [ownerUid, eventId, kind]);

  const chosen = (plan?.recipients || []).filter((r) => !off.includes(r.guestDocId));

  async function send() {
    if (sending || done || chosen.length === 0) return;
    setError('');
    setProgress({ done: 0, totals: { sent: 0 } });
    let last = null;
    try {
      const totals = await sendInChunks(
        chosen.map((r) => r.guestDocId),
        (guestDocIds) => call('sendGuestEmails', { ownerUid, eventId, kind, guestDocIds }),
        (p) => { last = p; setProgress(p); },
      );
      setDone(totals);
    } catch {
      setDone(last?.totals || { sent: 0 });
      setError('中途出錯，未寄晒。關閉之後再撳一次，會由未寄嘅繼續，唔會重複寄。');
    }
  }

  return (
    <Dialog title={copy.title} onClose={sending ? undefined : onClose}>
      {!plan && !error && <p className="text-sm text-slate-600 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> 計算緊要寄畀邊個…</p>}

      {plan && !done && (
        <>
          <p className="text-base font-bold text-slate-800">
            {plan.recipients.length === 0 ? copy.none : `會寄出 ${chosen.length} 封電郵`}
          </p>
          {plan.unrecordedSends && kind === 'invitation' && plan.recipients.length > 0 && (
            <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              你之前寄過喜帖，但系統當時冇記低寄咗畀邊個。請剔走已經收到嘅嘉賓，避免重複寄。
            </p>
          )}
          {plan.recipients.length > 0 && (
            <ul className="mt-3 max-h-60 overflow-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {plan.recipients.map((r) => (
                <li key={r.guestDocId}>
                  <label className="flex items-center gap-3 p-2 min-h-11 text-sm">
                    <input
                      type="checkbox"
                      disabled={sending}
                      checked={!off.includes(r.guestDocId)}
                      onChange={(e) => setOff(e.target.checked
                        ? off.filter((id) => id !== r.guestDocId)
                        : [...off, r.guestDocId])}
                    />
                    <span className="min-w-0">
                      <span className="block font-bold text-slate-800">
                        {r.name}{r.people > 1 ? `（一家 ${r.people} 人）` : ''}
                      </span>
                      <span className="block text-slate-600 break-all">{r.email}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <ul className="mt-3 text-sm text-slate-600 space-y-0.5">
            {Object.entries(SKIPPED).filter(([key]) => plan.skipped[key] > 0).map(([key, text]) => (
              <li key={key}>{plan.skipped[key]} {text}</li>
            ))}
          </ul>
        </>
      )}

      {done && (
        <div role="status" className="text-sm text-slate-700 space-y-1">
          <p className="text-base font-bold text-slate-800">已寄出 {done.sent} 封</p>
          {done.serviceError && (
            <p role="alert" className="text-rose-700">
              寄信服務暫時出咗問題，唔關嘉賓電郵地址事。已經停止寄出，未寄嘅嘉賓唔會漏，修復之後再撳一次就得。（錯誤編號：{done.serviceError}）
            </p>
          )}
          {done.failed > 0 && !done.serviceError && <p>{done.failed} 封寄唔到，請檢查電郵地址。下次一鍵寄出會再試。</p>}
          {done.unknown > 0 && <p>{done.unknown} 封未能確定，唔會自動重寄。</p>}
          {done.skipped > 0 && <p>{done.skipped} 位已經寄過或者啱啱回覆咗，已略過。</p>}
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}

      <div className="mt-5 flex gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={sending}
          className="flex-1 min-h-11 rounded-xl border border-slate-300 text-slate-700 font-bold disabled:opacity-50"
        >
          {done ? '完成' : '取消'}
        </button>
        {plan && !done && plan.recipients.length > 0 && (
          <button
            type="button"
            onClick={send}
            disabled={sending || chosen.length === 0}
            className="flex-1 min-h-11 rounded-xl bg-rose-600 text-white font-bold hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-600"
          >
            {sending ? `寄緊 ${progress.done}／${chosen.length}…` : copy.button(chosen.length)}
          </button>
        )}
      </div>
    </Dialog>
  );
}

/** One guest, one message, sent by the couple from their own WhatsApp. */
export function WhatsappDialog({ guest, ownerUid, eventId, eventName, rsvpOpen, onOpened, onClose }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    call('createGuestShareLink', { ownerUid, eventId, guestDocId: guest.id })
      .then(({ url }) => {
        if (!cancelled) setText(whatsappText({ guestName: guest.name, eventName, url, rsvpOpen }));
      })
      .catch(() => { if (!cancelled) setError('整唔到專屬連結，請稍後再試。'); });
    return () => { cancelled = true; };
  }, [ownerUid, eventId, guest.id, guest.name, eventName, rsvpOpen]);

  return (
    <Dialog title={`WhatsApp 發送畀 ${guest.name}`} onClose={onClose}>
      <p className="text-sm text-slate-600">
        {guest.phone ? `會打開同 ${guest.phone} 嘅對話，由你自己撳傳送。` : '呢位嘉賓未有電話，打開 WhatsApp 之後要自己揀聯絡人。'}
        連結只屬於呢位嘉賓，請唔好轉發畀其他人。
      </p>
      {error ? <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p> : (
        <textarea
          rows={7}
          aria-label="訊息內容"
          value={text}
          placeholder="準備緊專屬連結…"
          onChange={(e) => setText(e.target.value)}
          className="mt-3 w-full rounded-xl border border-slate-300 p-3 text-sm break-all placeholder:text-slate-500"
        />
      )}
      {text && (
        <a
          href={whatsappUrl(guest.phone, text)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => onOpened(guest)}
          className="mt-3 min-h-11 rounded-xl bg-emerald-700 text-white font-bold flex items-center justify-center hover:bg-emerald-800"
        >
          打開 WhatsApp
        </a>
      )}
    </Dialog>
  );
}

function Dialog({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div role="dialog" aria-modal="true" aria-label={title} className="bg-white rounded-2xl p-5 w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 mb-3">
          <h3 className="text-lg font-bold text-slate-800">{title}</h3>
          {onClose && (
            <button type="button" onClick={onClose} aria-label="關閉" className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
