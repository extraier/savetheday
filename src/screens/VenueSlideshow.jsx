import { useCallback, useEffect, useRef, useState } from 'react';
import { Expand } from 'lucide-react';
import { getVenueSlideshow, nextIndex } from '../lib/venueLink';

const REFRESH_MS = 20_000;
const PHOTO_MS = 8_000;
const MESSAGE_MS = 10_000;

const CSS = `
.venue-root { --bg: #0d0c0b; --card: #f4ece0; --ink: #3a2a20; --from: #7a5a48; --mark: #a3402b;
  --glow: transparent;
  position: fixed; inset: 0; background: radial-gradient(ellipse at center, var(--glow), transparent 70%), var(--bg);
  color: #f6efe6; overflow: hidden;
  font-family: "Noto Serif TC", "PingFang TC", "Songti TC", serif; cursor: none; }
.venue-root.show-cursor { cursor: default; }
.venue-root[data-theme="red"] { --bg: #2a0608; --glow: rgba(165,28,36,0.35); --card: #a51c24; --ink: #fbeacb;
  --from: #f2c57c; --mark: #f2c57c; }
.venue-root[data-theme="pink"] { --bg: #2a1119; --glow: rgba(214,92,130,0.28); --card: #fbe1e8; --ink: #5c1f35;
  --from: #a24564; --mark: #c8325e; }
.venue-slide { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  animation: venue-in 900ms ease both; }
.venue-backdrop { position: absolute; inset: -40px; background-size: cover; background-position: center;
  filter: blur(40px) brightness(0.35); }
.venue-photo { position: relative; max-width: 92vw; max-height: 84vh; object-fit: contain;
  border-radius: 6px; box-shadow: 0 30px 80px rgba(0,0,0,0.55); }
.venue-credit { position: absolute; left: 4vw; bottom: 4vh; font-size: clamp(16px, 2vw, 28px);
  color: rgba(246,239,230,0.85); text-shadow: 0 2px 12px rgba(0,0,0,0.6); }
.venue-credit small { display: block; font-size: 0.75em; opacity: 0.75; margin-top: 4px; }
.venue-card { position: relative; width: min(78vw, 1100px); padding: 7vh 6vw; background: var(--card);
  color: var(--ink); border-radius: 4px; box-shadow: 0 30px 80px rgba(0,0,0,0.5); text-align: center;
  padding-top: 11vh; }
.venue-card::before { content: "囍"; position: absolute; top: 3vh; left: 50%; transform: translateX(-50%);
  font-size: clamp(20px, 2.4vw, 34px); color: var(--mark); opacity: 0.85; }
.venue-quote { font-size: clamp(28px, 4.2vw, 72px); line-height: 1.45; letter-spacing: 0.02em;
  overflow-wrap: anywhere; }
.venue-from { margin-top: 4vh; font-size: clamp(16px, 1.8vw, 28px); color: var(--from); }
.venue-title { position: absolute; top: 3vh; left: 0; right: 0; text-align: center;
  font-size: clamp(14px, 1.4vw, 22px); letter-spacing: 0.3em; color: rgba(246,239,230,0.55); }
.venue-empty { text-align: center; padding: 0 8vw; }
.venue-empty h1 { font-size: clamp(32px, 5vw, 80px); font-weight: 500; }
.venue-empty p { margin-top: 2vh; font-size: clamp(16px, 2vw, 28px); color: rgba(246,239,230,0.7); }
.venue-full { position: absolute; top: 2.5vh; right: 2vw; display: inline-flex; align-items: center; gap: 8px;
  min-height: 44px; padding: 0 18px; border-radius: 999px; border: 1px solid rgba(246,239,230,0.35);
  background: rgba(0,0,0,0.35); color: #f6efe6; font: 600 15px system-ui, sans-serif; cursor: pointer; }
@keyframes venue-in { from { opacity: 0; transform: scale(1.015); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .venue-slide { animation: none; } }
`;

const keyOf = (slide) => (slide ? `${slide.kind}:${slide.id}` : '');

/**
 * Full-screen venue slideshow. Opened from the couple's venue link on
 * the venue computer; no login. Shows guest photos and messages the
 * couple has not hidden, and picks up new ones every 20 seconds.
 */
export default function VenueSlideshow({ token, load = getVenueSlideshow }) {
  const [state, setState] = useState({ status: 'loading', title: '', slides: [], theme: 'classic' });
  const [current, setCurrent] = useState('');
  const [cursor, setCursor] = useState(true);
  const slidesRef = useRef([]);

  const refresh = useCallback(async () => {
    try {
      const { title, slides, theme = 'classic' } = await load(token);
      slidesRef.current = slides;
      setState({ status: 'ready', title, slides, theme });
      setCurrent((cur) => (slides.some((s) => keyOf(s) === cur) ? cur : keyOf(slides[0])));
    } catch (err) {
      if (err?.code === 'functions/not-found' || err?.code === 'not-found') {
        setState({ status: 'gone', title: '', slides: [], theme: 'classic' });
      } else {
        setState((s) => (s.status === 'loading' ? { ...s, status: 'offline' } : s));
      }
    }
  }, [load, token]);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const slide = state.slides.find((s) => keyOf(s) === current) || null;

  useEffect(() => {
    if (!slide || state.slides.length < 2) return undefined;
    const id = setTimeout(() => {
      const list = slidesRef.current;
      setCurrent(keyOf(list[nextIndex(list, keyOf(slide))]));
    }, slide.kind === 'message' ? MESSAGE_MS : PHOTO_MS);
    return () => clearTimeout(id);
  }, [slide, state.slides.length]);

  // Preload the next photo so it appears without a blank frame.
  useEffect(() => {
    const list = state.slides;
    const next = list[nextIndex(list, current)];
    if (next?.kind === 'photo') {
      const img = new Image();
      img.src = next.url;
    }
  }, [current, state.slides]);

  useEffect(() => {
    let timer;
    const wake = () => {
      setCursor(true);
      clearTimeout(timer);
      timer = setTimeout(() => setCursor(false), 3000);
    };
    wake();
    window.addEventListener('mousemove', wake);
    return () => { window.removeEventListener('mousemove', wake); clearTimeout(timer); };
  }, []);

  const goFull = () => document.documentElement.requestFullscreen?.().catch(() => {});

  return (
    <div className={`venue-root${cursor ? ' show-cursor' : ''}`} data-theme={state.theme} data-testid="venue-slideshow">
      <style>{CSS}</style>
      {state.status === 'gone' && (
        <div className="venue-slide"><div className="venue-empty"><h1>呢條投影連結已經取消</h1><p>請新人喺 Save The Day 開一條新連結。</p></div></div>
      )}
      {state.status === 'offline' && (
        <div className="venue-slide"><div className="venue-empty"><h1>連線中斷</h1><p>會自動再試，請檢查網絡。</p></div></div>
      )}
      {state.status === 'loading' && (
        <div className="venue-slide"><div className="venue-empty"><p>載入緊…</p></div></div>
      )}
      {state.status === 'ready' && !slide && (
        <div className="venue-slide">
          <div className="venue-empty">
            <h1>{state.title || '歡迎'}</h1>
            <p>嘉賓上載嘅相同祝福會喺呢度出現</p>
          </div>
        </div>
      )}
      {slide?.kind === 'photo' && (
        <div className="venue-slide" key={current}>
          <div className="venue-backdrop" style={{ backgroundImage: `url("${slide.url}")` }} aria-hidden="true" />
          <img className="venue-photo" src={slide.url} alt={slide.caption || `${slide.name} 上載嘅相`} />
          {(slide.name || slide.caption) && (
            <div className="venue-credit">
              {slide.caption || null}
              {slide.name && <small>📷 {slide.name}</small>}
            </div>
          )}
        </div>
      )}
      {slide?.kind === 'message' && (
        <div className="venue-slide" key={current}>
          <figure className="venue-card">
            <blockquote className="venue-quote">{slide.text}</blockquote>
            {slide.name && <figcaption className="venue-from">— {slide.name}</figcaption>}
          </figure>
        </div>
      )}
      {state.status === 'ready' && state.title && slide && <div className="venue-title">{state.title}</div>}
      {cursor && (
        <button type="button" className="venue-full" onClick={goFull}>
          <Expand size={18} aria-hidden="true" /> 全螢幕
        </button>
      )}
    </div>
  );
}
