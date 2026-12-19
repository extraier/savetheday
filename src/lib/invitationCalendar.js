// 加入行事曆 for the guest invitation: an .ics file and a Google Calendar
// link. Wedding times are Hong Kong local time (UTC+8, no daylight saving).

export const DEFAULT_EVENT_HOURS = 4;
const HK_OFFSET_HOURS = 8;

/** { start, end } as UTC Date objects, or null without a valid date. */
export function eventWindow(dateStr, timeStr, hours = DEFAULT_EVENT_HOURS) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const time = typeof timeStr === 'string' && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = time ? time.split(':').map(Number) : [0, 0];
  // Rejects days such as 2027-02-31, which Date would roll over.
  if (new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) !== dateStr) return null;
  const start = new Date(Date.UTC(y, m - 1, d, hh - HK_OFFSET_HOURS, mm));
  return { start, end: new Date(start.getTime() + hours * 3_600_000), allDay: time === null };
}

const stamp = (date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const dayStamp = (dateStr) => dateStr.replace(/-/g, '');

function nextDay(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

// RFC 5545 text: escape \ ; , and newlines; fold lines at 75 octets.
function icsText(value) {
  return String(value || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const parts = [];
  let current = '';
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += ch;
    size += n;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** Contents of an .ics file for the wedding, or '' without a date. */
export function weddingIcs({ title, dateStr, timeStr, venue, address, uid, now = new Date() }) {
  const window = eventWindow(dateStr, timeStr);
  if (!window) return '';
  const when = window.allDay
    ? [`DTSTART;VALUE=DATE:${dayStamp(dateStr)}`, `DTEND;VALUE=DATE:${dayStamp(nextDay(dateStr))}`]
    : [`DTSTART:${stamp(window.start)}`, `DTEND:${stamp(window.end)}`];
  const location = [venue, address].filter(Boolean).join(', ');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Save The Day//Invitation//ZH-HK',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid || `${dayStamp(dateStr)}-wedding`}@savetheday.io`,
    `DTSTAMP:${stamp(now)}`,
    ...when,
    `SUMMARY:${icsText(title || '婚禮')}`,
    ...(location ? [`LOCATION:${icsText(location)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/** Google Calendar "add event" link, or '' without a date. */
export function googleCalendarUrl({ title, dateStr, timeStr, venue, address }) {
  const window = eventWindow(dateStr, timeStr);
  if (!window) return '';
  const dates = window.allDay
    ? `${dayStamp(dateStr)}/${dayStamp(nextDay(dateStr))}`
    : `${stamp(window.start)}/${stamp(window.end)}`;
  const params = new URLSearchParams({ action: 'TEMPLATE', text: title || '婚禮', dates });
  const location = [venue, address].filter(Boolean).join(', ');
  if (location) params.set('location', location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Start a download of the .ics file in the browser. */
export function downloadIcs(contents, filename = 'wedding.ics') {
  const blob = new Blob([contents], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
