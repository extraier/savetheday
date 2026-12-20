import { Check, Clock, Trash2 } from 'lucide-react';
import { slotLabel } from '../../lib/shotList';

/**
 * The tick list itself, shared by the couple's tab and the
 * photographer's page. Big tap targets: it is used on a phone,
 * on the day, often one-handed.
 */
export function ShotChecklist({ shots, slotsById = {}, onToggle, onDelete = null, busyId = '' }) {
  const done = shots.filter((s) => s.done).length;
  return (
    <div>
      <div className="flex items-center gap-3 mb-3" aria-live="polite">
        <div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${shots.length ? (done / shots.length) * 100 : 0}%` }} />
        </div>
        <span className="text-sm font-bold text-slate-600 whitespace-nowrap" data-testid="shot-progress">已影 {done} / {shots.length}</span>
      </div>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white" data-testid="shot-list">
        {shots.map((s) => {
          const slot = slotLabel(slotsById, s.rundownId);
          return (
            <li key={s.id} className="flex items-start gap-3 px-3 py-2">
              <button
                type="button"
                role="checkbox"
                aria-checked={s.done}
                aria-label={s.title}
                onClick={() => onToggle(s)}
                disabled={busyId === s.id}
                className={`mt-0.5 flex h-11 w-11 flex-none items-center justify-center rounded-xl border-2 transition-colors disabled:opacity-60 ${s.done ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300 bg-white text-transparent hover:border-emerald-400'}`}
              >
                <Check className="h-6 w-6" aria-hidden="true" />
              </button>
              <div className="min-w-0 flex-1 py-2">
                <p className={`font-bold ${s.done ? 'text-slate-400 line-through' : 'text-slate-800'}`}>{s.title}</p>
                {(slot || s.note) && (
                  <p className="mt-0.5 text-sm text-slate-500">
                    {slot && (
                      <span className="mr-2 inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-700">
                        <Clock className="h-3 w-3" aria-hidden="true" /> {slot}
                      </span>
                    )}
                    {s.note}
                  </p>
                )}
              </div>
              {onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(s)}
                  className="mt-0.5 flex h-11 w-11 flex-none items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                  aria-label={`刪除 ${s.title}`}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
