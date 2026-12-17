import { useState } from 'react';
import { MAX_CATEGORY_LABEL, categoryNameProblem, newCategoryId } from '../lib/rundownCategories';

/**
 * Add and rename 大日流程 categories. Entries hold only the category id,
 * so nothing here writes to an entry.
 */
export function RundownCategoryManager({ categories, counts, onSave, onRemove, onClose }) {
  const [drafts, setDrafts] = useState({});
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const rename = (c) => {
    const label = (drafts[c.id] ?? c.label).trim();
    const problem = categoryNameProblem(label, categories, c.id);
    setError(problem || '');
    if (problem) return;
    if (label !== c.label) onSave(c.id, label);
    setDrafts(({ [c.id]: _done, ...rest }) => rest);
  };
  const add = () => {
    const problem = categoryNameProblem(name, categories);
    setError(problem || '');
    if (problem) return;
    onSave(newCategoryId(), name.trim());
    setName('');
  };

  return (
    <section
      aria-label="管理分類"
      className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-700">管理分類</h3>
        <button type="button" onClick={onClose} className="text-sm font-bold text-rose-600">
          完成
        </button>
      </div>
      <p className="text-xs text-slate-500">改名之後，用緊呢個分類嘅流程會跟住更新。</p>
      {categories.map((c) => {
        const value = drafts[c.id] ?? c.label;
        return (
          <div key={c.id} className="flex items-center gap-2">
            <input
              type="text"
              aria-label={`分類名：${c.label}`}
              maxLength={MAX_CATEGORY_LABEL}
              value={value}
              onChange={(e) => setDrafts((d) => ({ ...d, [c.id]: e.target.value }))}
              className="flex-1 min-w-0 p-2 rounded-lg border border-slate-300 text-sm bg-white"
            />
            <span className="text-xs text-slate-500 w-12 text-right">{counts[c.id] || 0} 項</span>
            {value.trim() !== c.label ? (
              <button
                type="button"
                onClick={() => rename(c)}
                className="w-16 py-1.5 text-xs font-bold rounded-lg bg-rose-600 text-white"
              >
                改名
              </button>
            ) : (c.custom && !counts[c.id]) || c.renamed ? (
              <button
                type="button"
                onClick={() => onRemove(c.id)}
                aria-label={`${c.custom ? '刪除' : '還原'} ${c.label}`}
                className="w-16 py-1.5 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-600"
              >
                {c.custom ? '刪除' : '還原'}
              </button>
            ) : (
              <span className="w-16" />
            )}
          </div>
        );
      })}
      <div className="flex items-center gap-2 pt-1">
        <input
          type="text"
          aria-label="新分類名"
          placeholder="新分類，例: 酒店 check-in"
          maxLength={MAX_CATEGORY_LABEL}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) add();
          }}
          className="flex-1 min-w-0 p-2 rounded-lg border border-slate-300 text-sm bg-white"
        />
        <button
          type="button"
          onClick={add}
          disabled={!name.trim()}
          className="px-3 py-2 text-xs font-bold rounded-lg bg-indigo-600 text-white disabled:bg-slate-300"
        >
          加入分類
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs font-bold text-red-600">
          {error}
        </p>
      )}
    </section>
  );
}
