// Guest list search and CSV export.
//
// Search matches name, email or phone. Phone digits match ignoring spaces,
// dashes and a leading +852, so "9123 4567" finds "+852 91234567".
//
// The export never includes gift (人情) amounts: it is a contact and RSVP
// list, and helpers without canViewGiftAmount must never get amounts.

const digits = (value) => String(value || '').replace(/\D/g, '').replace(/^852(?=\d{8}$)/, '');

export function guestMatches(guest, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const name = String(guest?.name || '').toLowerCase();
  const email = String(guest?.email || '').toLowerCase();
  if (name.includes(q) || email.includes(q)) return true;
  const qDigits = digits(q);
  return qDigits.length >= 3 && digits(guest?.phone).includes(qDigits);
}

const RSVP_LABEL = { attending: '出席', declined: '唔出席' };
const INVITE_LABEL = { sent: '已寄出', failed: '寄唔到', sending: '未確定', unknown: '未確定' };

export const GUEST_EXPORT_COLUMNS = [
  '姓名', '電話', 'Email', '組別', '邀請人數', '回覆', '出席人數', '餐飲', '證婚', '枱號', '電郵喜帖', '已打開連結', '已報到',
];

function partySize(guest) {
  if (guest.rsvpStatus !== 'attending') return '';
  return Number.isInteger(guest.rsvpPartySize) && guest.rsvpPartySize > 0 ? guest.rsvpPartySize : 1;
}

export function guestExportRows(guests) {
  return (guests || [])
    .filter((g) => g && g.source !== 'walk-in')
    .map((g) => [
      g.name || '',
      g.phone || '',
      g.email || '',
      g.group || '',
      Number.isInteger(g.headCount) && g.headCount > 0 ? g.headCount : 1,
      RSVP_LABEL[g.rsvpStatus] || '未回覆',
      partySize(g),
      g.rsvpStatus === 'attending' ? g.rsvpMealChoice || '' : '',
      RSVP_LABEL[g.rsvpCeremonyStatus] || '',
      g.tableNumber || '',
      INVITE_LABEL[g.inviteStatus] || '',
      g.linkOpenedAt ? '是' : '',
      g.hasAttended ? '是' : '',
    ]);
}

// Excel runs a cell that starts with = + - @ as a formula; quote it as text.
function cell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV with a BOM so Excel opens Chinese text correctly. */
export function guestsCsv(guests) {
  const lines = [GUEST_EXPORT_COLUMNS, ...guestExportRows(guests)].map((row) => row.map(cell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function downloadGuestsCsv(guests, eventName) {
  const blob = new Blob([guestsCsv(guests)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = String(eventName || '嘉賓名單').replace(/[\\/:*?"<>|]/g, '').trim() || '嘉賓名單';
  a.href = url;
  a.download = `${safeName}-嘉賓名單.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
