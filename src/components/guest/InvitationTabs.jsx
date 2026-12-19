import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, CalendarPlus, Camera, ChevronLeft, ChevronRight, Download, ExternalLink, Heart, Home, MapPin, Music, VolumeX, X } from 'lucide-react';
import { downloadIcs, googleCalendarUrl, weddingIcs } from '../../lib/invitationCalendar';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/** 「2027年3月14日（星期日）」 from YYYY-MM-DD, or '' when unreadable. */
export function chineseDateLabel(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  if (day.toISOString().slice(0, 10) !== dateStr) return '';
  return `${y}年${m}月${d}日（星期${WEEKDAYS[day.getUTCDay()]}）`;
}

/** Whole days from today (Hong Kong) to the wedding day; null without a date. */
export function daysUntil(dateStr, now = Date.now()) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const today = new Date(now + 8 * 3_600_000);
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((Date.UTC(y, m - 1, d) - todayUtc) / 86_400_000);
}

// The guest cards are shared with the original page and use Tailwind's
// rose palette. Inside a themed invitation, map those classes onto the
// theme instead. Green (done / checked-in) keeps its meaning.
const tint = 'color-mix(in srgb, var(--inv-action) 7%, var(--inv-card))';
const THEMED_CARDS_CSS = `
.inv-themed :is(.bg-rose-50,.bg-pink-50,.hover\\:bg-rose-50:hover){background-color:${tint}}
.inv-themed :is(.border-rose-200,.border-rose-300,.border-pink-200){border-color:var(--inv-line)}
.inv-themed :is(.border-rose-400,.border-rose-600){border-color:var(--inv-action)}
.inv-themed :is(.text-rose-500,.text-rose-600,.text-rose-700){color:var(--inv-action)}
.inv-themed :is(.bg-rose-600,.hover\\:bg-rose-700:hover){background-color:var(--inv-action);color:var(--inv-action-ink)}
.inv-themed .hover\\:bg-rose-700:hover{filter:brightness(.92)}
.inv-themed :is(.ring-rose-400,.focus\\:ring-rose-400:focus){--tw-ring-color:var(--inv-action)}
`;

// Motion: the cover arrives piece by piece; opening splits the card like
// a pair of doors through the 囍; tab changes fade up. Everything is off
// when the phone asks for reduced motion.
const OPEN_MS = 900;
const MOTION_CSS = `
@keyframes inv-rise{from{opacity:0;transform:translateY(14px);filter:blur(3px)}to{opacity:1;transform:none;filter:none}}
@keyframes inv-seal{from{opacity:0;transform:scale(.7);filter:blur(6px)}60%{opacity:1}to{opacity:1;transform:none;filter:none}}
@keyframes inv-frame{from{clip-path:inset(50% 50% 50% 50% round 2rem);opacity:0}to{clip-path:inset(0 0 0 0 round 2rem);opacity:.55}}
@keyframes inv-door-l{to{transform:perspective(1200px) rotateY(-100deg)}}
@keyframes inv-door-r{to{transform:perspective(1200px) rotateY(100deg)}}
@keyframes inv-fade{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.inv-in{animation:inv-rise .7s cubic-bezier(.16,1,.3,1) both;animation-delay:var(--d,0ms)}
.inv-seal{animation:inv-seal .9s cubic-bezier(.16,1,.3,1) both}
.inv-frame{animation:inv-frame 1.1s cubic-bezier(.16,1,.3,1) .1s both}
.inv-door{position:fixed;top:0;bottom:0;width:50%;z-index:50;overflow:hidden;backface-visibility:hidden}
.inv-door-l{left:0;transform-origin:left center;animation:inv-door-l ${OPEN_MS}ms cubic-bezier(.65,0,.35,1) both;box-shadow:inset -10px 0 24px -12px rgba(0,0,0,.35)}
.inv-door-r{right:0;transform-origin:right center;animation:inv-door-r ${OPEN_MS}ms cubic-bezier(.65,0,.35,1) both;box-shadow:inset 10px 0 24px -12px rgba(0,0,0,.35)}
.inv-door span{position:absolute;top:50%;font-size:7rem;line-height:1;transform:translateY(-50%)}
.inv-door-l span{right:0;transform:translate(50%,-50%)}
.inv-door-r span{left:0;transform:translate(-50%,-50%)}
.inv-tab{animation:inv-fade .45s cubic-bezier(.16,1,.3,1) both}
@media (prefers-reduced-motion:reduce){.inv-in,.inv-seal,.inv-frame,.inv-tab{animation:none}.inv-door{display:none}}
`;

const TABS = [
  { id: 'home', label: '首頁', Icon: Home },
  { id: 'schedule', label: '日程', Icon: CalendarDays },
  { id: 'wishes', label: '祝福', Icon: Heart },
  { id: 'photos', label: '相片', Icon: Camera },
];

/**
 * The guest invitation as a designed piece: a cover, then four tabs.
 * `parts` are the existing guest cards (RSVP, QR, message, photos, red
 * packet), so every guest function works exactly as before.
 */
export function InvitationTabs({
  theme,
  guest,
  eventName,
  eventDate,
  eventTime,
  eventVenue,
  eventAddress,
  preview = false,
  onExitPreview = null,
  parts,
  startOpen = false,
  coverUrl = null,
  story = null,
  music = null,
}) {
  const [opened, setOpened] = useState(startOpen);
  const [doors, setDoors] = useState(false);
  useEffect(() => {
    if (!doors) return undefined;
    const t = setTimeout(() => setDoors(false), OPEN_MS + 50);
    return () => clearTimeout(t);
  }, [doors]);
  function openInvitation() {
    setOpened(true);
    setDoors(true);
  }
  const [tab, setTab] = useState('home');
  const hasStory = Boolean(story && (story.text || story.photos?.length));
  const dateLabel = chineseDateLabel(eventDate);
  const calendar = { title: eventName || '婚禮', dateStr: eventDate, timeStr: eventTime, venue: eventVenue, address: eventAddress };
  const ics = weddingIcs({ ...calendar, uid: guest?.qEvent || undefined });
  const google = googleCalendarUrl(calendar);
  const vars = {
    '--inv-cover-bg': theme.cover.bg,
    '--inv-cover-ink': theme.cover.ink,
    '--inv-cover-accent': theme.cover.accent,
    '--inv-cover-muted': theme.cover.muted,
    '--inv-bg': theme.page.bg,
    '--inv-card': theme.page.card,
    '--inv-ink': theme.page.ink,
    '--inv-muted': theme.page.muted,
    '--inv-line': theme.page.line,
    '--inv-action': theme.action.bg,
    '--inv-action-ink': theme.action.ink,
    fontFamily: theme.body,
  };
  const display = { fontFamily: theme.display };
  const days = daysUntil(eventDate);
  const mapsUrl = eventAddress || eventVenue
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([eventVenue, eventAddress].filter(Boolean).join(' '))}`
    : '';

  const banner = preview && (
    <div role="note" className="sticky top-0 z-40 flex items-center justify-between gap-3 bg-amber-300 px-4 py-2 text-sm font-bold text-amber-950">
      <span>預覽模式：嘉賓會見到呢個樣，回覆同留言唔會送出</span>
      {onExitPreview && (
        <button type="button" onClick={onExitPreview} className="shrink-0 rounded-lg bg-amber-950 px-3 py-1 text-amber-50">
          離開預覽
        </button>
      )}
    </div>
  );

  if (!opened) {
    return (
      <div style={vars} data-testid="invitation-cover-screen" className="max-w-md mx-auto">
        <style>{MOTION_CSS}</style>
        {banner}
        <section
          className="relative flex min-h-[100svh] flex-col items-center justify-center px-8 py-16 text-center"
          style={{ background: 'var(--inv-cover-bg)', color: 'var(--inv-cover-ink)' }}
        >
          <div aria-hidden="true" className="inv-frame absolute inset-5 rounded-[2rem] border" style={{ borderColor: 'var(--inv-cover-accent)', opacity: 0.55 }} />
          {coverUrl ? (
            <div className="inv-seal relative mb-2 w-[62%] max-w-[15rem]">
              <img
                src={coverUrl}
                alt="新人相"
                fetchPriority="high"
                className="aspect-[4/5] w-full rounded-[1.75rem] object-cover"
                style={{ boxShadow: '0 18px 40px -18px rgba(0,0,0,.55)', outline: '1px solid var(--inv-cover-accent)', outlineOffset: '6px' }}
              />
              <span
                aria-hidden="true"
                className="absolute -bottom-6 left-1/2 flex h-14 w-14 -translate-x-1/2 items-center justify-center rounded-full text-3xl leading-none"
                style={{ ...display, background: 'var(--inv-cover-bg)', color: 'var(--inv-cover-accent)', border: '1px solid var(--inv-cover-accent)' }}
              >
                囍
              </span>
            </div>
          ) : (
            <p aria-hidden="true" className="inv-seal text-6xl leading-none" style={{ ...display, color: 'var(--inv-cover-accent)' }}>囍</p>
          )}
          <p className="inv-in mt-8 text-sm tracking-[0.3em]" style={{ '--d': '350ms', color: 'var(--inv-cover-muted)' }}>誠邀 {guest?.name || '閣下'}</p>
          <h1 className="inv-in mt-4 text-[2.5rem] font-bold leading-tight text-balance" style={{ ...display, '--d': '500ms' }}>
            {eventName || '婚禮'}
          </h1>
          <div className="inv-in mt-8 h-px w-16" style={{ '--d': '650ms', background: 'var(--inv-cover-accent)' }} />
          {dateLabel && <p className="inv-in mt-8 text-lg" style={{ ...display, '--d': '750ms' }}>{dateLabel}</p>}
          {eventTime && <p className="inv-in mt-1 text-base" style={{ '--d': '820ms', color: 'var(--inv-cover-muted)' }}>{eventTime} 恭候</p>}
          {eventVenue && <p className="inv-in mt-4 text-base" style={{ '--d': '900ms', color: 'var(--inv-cover-muted)' }}>{eventVenue}</p>}
          <button
            type="button"
            onClick={openInvitation}
            className="inv-in relative mt-12 rounded-full px-8 py-3.5 text-base font-bold shadow-[0_8px_24px_rgba(0,0,0,0.25)] transition-transform active:scale-[0.98]"
            style={{ '--d': '1100ms', background: 'var(--inv-cover-accent)', color: 'var(--inv-cover-bg)' }}
          >
            查看邀請函
          </button>
        </section>
      </div>
    );
  }

  return (
    <div style={{ ...vars, background: 'var(--inv-bg)', color: 'var(--inv-ink)' }} className="max-w-md mx-auto min-h-[100svh] pb-24" data-testid="invitation-tabs">
      <style>{MOTION_CSS}</style>
      {doors && (
        <div aria-hidden="true" data-testid="invitation-doors">
          {['l', 'r'].map((side) => (
            <div key={side} className={`inv-door inv-door-${side}`} style={{ background: 'var(--inv-cover-bg)' }}>
              <span style={{ ...display, color: 'var(--inv-cover-accent)' }}>囍</span>
            </div>
          ))}
        </div>
      )}
      {banner}
      <header className="relative px-6 pt-8 pb-6 text-center" style={{ background: 'var(--inv-cover-bg)', color: 'var(--inv-cover-ink)' }}>
        {music?.url && <MusicButton url={music.url} title={music.title} />}
        <h1 className="text-2xl font-bold text-balance" style={display}>{eventName || '婚禮'}</h1>
        {dateLabel && <p className="mt-1 text-sm" style={{ color: 'var(--inv-cover-muted)' }}>{dateLabel}{eventTime ? ` · ${eventTime}` : ''}</p>}
      </header>

      <style>{THEMED_CARDS_CSS}</style>
      <main key={tab} className="inv-themed inv-tab px-4 pt-5 space-y-4">
        {tab === 'home' && (
          <>
            <section className="rounded-2xl border p-6 text-center" style={{ background: 'var(--inv-card)', borderColor: 'var(--inv-line)' }}>
              <p className="text-sm" style={{ color: 'var(--inv-muted)' }}>親愛的嘉賓</p>
              <p className="mt-1 text-2xl font-bold" style={display}>{guest?.name}</p>
              {guest?.tableNumber ? (
                <p className="mt-4 text-sm" style={{ color: 'var(--inv-muted)' }}>
                  您的座位
                  <span className="mt-1 block text-4xl font-bold tabular-nums" style={{ ...display, color: 'var(--inv-action)' }}>
                    {/^\d+$/.test(String(guest.tableNumber)) ? `第 ${guest.tableNumber} 枱` : guest.tableNumber}
                  </span>
                </p>
              ) : (
                <p className="mt-4 text-sm" style={{ color: 'var(--inv-muted)' }}>座位安排稍後公佈</p>
              )}
            </section>
            {days !== null && (
              <p className="rounded-2xl border px-5 py-4 text-center text-base" style={{ background: 'var(--inv-card)', borderColor: 'var(--inv-line)' }} data-testid="invitation-countdown">
                {days > 0 ? (
                  <>距離大日仲有 <strong className="text-2xl tabular-nums" style={{ ...display, color: 'var(--inv-action)' }}>{days}</strong> 日</>
                ) : days === 0 ? (
                  <strong style={{ color: 'var(--inv-action)' }}>今日就係大日子！</strong>
                ) : (
                  <span style={{ color: 'var(--inv-muted)' }}>多謝你嚟見證我哋嘅婚禮</span>
                )}
              </p>
            )}
            {parts.rsvp}
            {parts.entryPass}
          </>
        )}

        {tab === 'schedule' && (
          <>
            <section className="rounded-2xl border p-5" style={{ background: 'var(--inv-card)', borderColor: 'var(--inv-line)' }}>
              <h2 className="text-lg font-bold" style={display}>婚禮資料</h2>
              <dl className="mt-3 space-y-3 text-base">
                {dateLabel && (
                  <div className="flex gap-3">
                    <dt className="sr-only">日期</dt>
                    <CalendarDays className="mt-0.5 h-5 w-5 shrink-0" style={{ color: 'var(--inv-action)' }} aria-hidden="true" />
                    <dd>{dateLabel}{eventTime ? `　${eventTime}` : ''}</dd>
                  </div>
                )}
                {(eventVenue || eventAddress) && (
                  <div className="flex gap-3">
                    <dt className="sr-only">地點</dt>
                    <MapPin className="mt-0.5 h-5 w-5 shrink-0" style={{ color: 'var(--inv-action)' }} aria-hidden="true" />
                    <dd>
                      {eventVenue}
                      {eventAddress && <span className="block text-sm" style={{ color: 'var(--inv-muted)' }}>{eventAddress}</span>}
                      {mapsUrl && (
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-sm font-bold underline underline-offset-4"
                          style={{ color: 'var(--inv-action)' }}
                        >
                          喺 Google 地圖開 <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </dd>
                  </div>
                )}
              </dl>
              {ics && (
                <div className="mt-5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => downloadIcs(ics, 'wedding.ics')}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold"
                    style={{ background: 'var(--inv-action)', color: 'var(--inv-action-ink)' }}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" /> 加入行事曆
                  </button>
                  <a
                    href={google}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-bold"
                    style={{ borderColor: 'var(--inv-line)', color: 'var(--inv-ink)' }}
                  >
                    <CalendarPlus className="h-4 w-4" aria-hidden="true" /> Google 日曆
                  </a>
                </div>
              )}
            </section>
          </>
        )}

        {tab === 'wishes' && (
          <>
            {parts.message}
            {parts.redPacket}
          </>
        )}

        {tab === 'photos' && (
          <div className="space-y-4">
            {hasStory && <StorySection story={story} display={display} />}
            {parts.photos}
          </div>
        )}
      </main>

      <nav
        aria-label="喜帖分頁"
        className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t px-2 pb-[env(safe-area-inset-bottom)]"
        style={{ background: 'var(--inv-card)', borderColor: 'var(--inv-line)' }}
      >
        <ul className="grid grid-cols-4">
          {TABS.map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <li key={id}>
                <button
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => { setTab(id); window.scrollTo?.({ top: 0 }); }}
                  className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-xs font-bold"
                  style={{ color: active ? 'var(--inv-action)' : 'var(--inv-muted)' }}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" strokeWidth={active ? 2.4 : 1.8} />
                  {label}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

/** Off until the guest taps; the track only downloads then. */
function MusicButton({ url, title }) {
  const audio = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => audio.current?.pause(), []);
  async function toggle() {
    const el = audio.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    try {
      await el.play();
      setPlaying(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  const label = playing ? '停止音樂' : `播放音樂${title ? `：${title}` : ''}`;
  return (
    <>
      <audio ref={audio} src={url} preload="none" loop onPause={() => setPlaying(false)} />
      <button
        type="button"
        onClick={toggle}
        aria-pressed={playing}
        aria-label={label}
        title={failed ? '播放唔到，請再試' : label}
        className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full border"
        style={{ borderColor: 'var(--inv-cover-accent)', color: 'var(--inv-cover-accent)' }}
      >
        {playing ? <Music className="h-5 w-5 animate-pulse motion-reduce:animate-none" aria-hidden="true" /> : <VolumeX className="h-5 w-5" aria-hidden="true" />}
      </button>
    </>
  );
}

function StorySection({ story, display }) {
  const [open, setOpen] = useState(-1);
  const photos = story.photos || [];
  useEffect(() => {
    if (open < 0) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(-1);
      if (e.key === 'ArrowRight') setOpen((i) => (i + 1) % photos.length);
      if (e.key === 'ArrowLeft') setOpen((i) => (i - 1 + photos.length) % photos.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, photos.length]);
  return (
    <section
      className="rounded-2xl border px-5 py-5"
      style={{ background: 'var(--inv-card)', borderColor: 'var(--inv-line)' }}
      aria-labelledby="inv-story-title"
      data-testid="invitation-story"
    >
      <h2 id="inv-story-title" className="text-xl font-bold" style={display}>{story.title || '我們的故事'}</h2>
      {story.text && <p className="mt-3 whitespace-pre-line text-[15px] leading-7">{story.text}</p>}
      {photos.length > 0 && (
        <ul className="mt-4 grid grid-cols-3 gap-1.5">
          {photos.map((url, i) => (
            <li key={url}>
              <button type="button" onClick={() => setOpen(i)} className="block w-full overflow-hidden rounded-lg" aria-label={`睇大第 ${i + 1} 張相`}>
                <img src={url} alt="" loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {open >= 0 && createPortal(
        <div role="dialog" aria-modal="true" aria-label={`相簿第 ${open + 1} 張，共 ${photos.length} 張`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/90">
          <img src={photos[open]} alt={`相簿第 ${open + 1} 張`} className="max-h-[85svh] max-w-full object-contain" />
          <button type="button" autoFocus onClick={() => setOpen(-1)} aria-label="閂相" className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white">
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
          {photos.length > 1 && (
            <>
              <button type="button" onClick={() => setOpen((i) => (i - 1 + photos.length) % photos.length)} aria-label="上一張" className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white">
                <ChevronLeft className="h-6 w-6" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => setOpen((i) => (i + 1) % photos.length)} aria-label="下一張" className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white">
                <ChevronRight className="h-6 w-6" aria-hidden="true" />
              </button>
            </>
          )}
          <p className="absolute bottom-4 text-sm text-white/80 tabular-nums">{open + 1} / {photos.length}</p>
        </div>,
        document.body,
      )}
    </section>
  );
}
