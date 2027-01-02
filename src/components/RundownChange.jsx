import { changeRows } from '../lib/rundownShare';

/** Before and after of one suggestion, plus its note. */
export function RundownChange({ suggestion }) {
  return (
    <div className="mt-1 space-y-1 text-sm text-slate-700">
      {changeRows(suggestion).map((row) => (
        <p key={row.label}>
          <span className="text-slate-500">{row.label}：</span>
          {row.from !== null && <><del className="text-slate-400">{row.from}</del>{' → '}</>}
          <strong>{row.to}</strong>
        </p>
      ))}
      {suggestion.note && <p className="whitespace-pre-wrap break-words"><span className="text-slate-500">留言：</span>{suggestion.note}</p>}
    </div>
  );
}
