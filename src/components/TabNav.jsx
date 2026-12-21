import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, Crown } from 'lucide-react';
import { tabLabel, tabsForRole } from '../lib/tabs';
import { useUiLang } from '../lib/uiLang';

export function TabNav({ userRole, currentView, isPremium, helperPerms, onNavigate }) {
  // Note: isAdmin is intentionally NOT a TabNav input. Admin tabs are
  // surfaced in the role-switcher pill row (RoleSimulator.jsx), not here.
  const { lang, t } = useUiLang();
  const tabs = tabsForRole(userRole, helperPerms, false).map(([v, l]) => [v, tabLabel(l, lang)]);
  // One scrollable row on every screen size. Arrow buttons appear only on
  // the side that has hidden tabs, so phones get one line instead of three.
  const scrollRef = useRef(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const updateArrows = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);
  useEffect(() => {
    updateArrows();
    window.addEventListener('resize', updateArrows);
    return () => window.removeEventListener('resize', updateArrows);
  }, [updateArrows, tabs.length, lang]);
  useEffect(() => {
    // Keep the current tab visible when it is off to one side.
    const el = scrollRef.current;
    const active = el && el.querySelector('[aria-selected="true"]');
    if (active && typeof active.scrollIntoView === 'function') {
      active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [currentView]);
  const scrollBy = (dir) => {
    const el = scrollRef.current;
    if (el) el.scrollBy({ left: dir * Math.max(120, el.clientWidth * 0.7), behavior: 'smooth' });
  };
  const arrow = 'absolute top-0 bottom-0 z-10 flex items-center px-1 text-slate-500 hover:text-slate-800';
  return (
    <div className="relative">
      {canLeft && (
        <button type="button" onClick={() => scrollBy(-1)} aria-label={t('上一組', 'Scroll left')} className={`${arrow} left-0 bg-gradient-to-r from-white via-white to-transparent pr-3`}>
          <ChevronLeft className="w-5 h-5" />
        </button>
      )}
      {canRight && (
        <button type="button" onClick={() => scrollBy(1)} aria-label={t('下一組', 'Scroll right')} className={`${arrow} right-0 bg-gradient-to-l from-white via-white to-transparent pl-3`}>
          <ChevronRight className="w-5 h-5" />
        </button>
      )}
    <div ref={scrollRef} onScroll={updateArrows} className="flex flex-nowrap overflow-x-auto gap-x-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label={t('婚禮專案', 'Wedding project')}>
      {tabs.map(([view, label]) => {
        // Owner uses rose palette, reception/helper uses indigo, vendor uses emerald
        const color = userRole === 'owner' ? 'rose' : userRole === 'vendor' ? 'emerald' : 'indigo';
        const isPhotoTab = view === 'photo-drop';
        const icon = isPhotoTab ? <Camera className="w-4 h-4" /> : null;
        // Strip the leading emoji (first char if non-ASCII) so we can render
        // the icon separately for photo-drop. Other tabs just show the label.
        const displayLabel = icon ? label.replace(/^.{2}/, '').trim() : label;
        return (
          <NavTab key={view} current={currentView} view={view} onClick={onNavigate} color={color}>
            <span className="flex items-center gap-1">
              {icon}
              {displayLabel}
              {view === 'photo-drop' && isPremium && userRole === 'owner' && (
                <Crown className="w-3 h-3 text-amber-500" />
              )}
            </span>
          </NavTab>
        );
      })}
    </div>
    </div>
  );
}

function NavTab({ current, view, onClick, color, children }) {
  const active = current === view;
  const palette = {
    rose: { border: 'border-rose-500', text: 'text-rose-600' },
    indigo: { border: 'border-indigo-500', text: 'text-indigo-600' },
    emerald: { border: 'border-emerald-500', text: 'text-emerald-600' },
  }[color];
  return (
    <button
      onClick={() => onClick(view)}
      role="tab"
      aria-selected={active}
      className={`px-2.5 sm:px-4 py-2 sm:py-3 text-sm font-bold border-b-[3px] whitespace-nowrap flex items-center gap-1 ${
        active
          ? `${palette.border} ${palette.text}`
          : 'border-transparent text-slate-500 hover:text-slate-800'
      }`}
    >
      {children}
    </button>
  );
}
