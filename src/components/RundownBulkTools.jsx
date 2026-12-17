import { useMemo, useState } from 'react';
import { computeEndHHMM, LONG_ENTRY_MIN, resolveTypedName } from '../lib/rundownPure';
import { isDuplicateOf, parseRundownTable } from '../lib/rundownImport';
import { TEMPLATE_SECTIONS, buildTemplate } from '../lib/rundownTemplate';

const MAX_FILE_BYTES = 1024 * 1024;

/**
 * 套用範本 and 貼上匯入. Both show every row before anything is saved,
 * skip rows already in the rundown, never touch existing entries, and
 * can be undone right after.
 */
export function RundownBulkTools({
  entries = [],
  helpers = [],
  ownerNames,
  people = [],
  onAddMany,
  onRemoveMany,
}) {
  const [panel, setPanel] = useState(null); // null | 'template' | 'import'
  const [sections, setSections] = useState(TEMPLATE_SECTIONS.map((s) => s.id));
  const [text, setText] = useState('');
  const [fileError, setFileError] = useState('');
  const [added, setAdded] = useState(null); // ids of the last bulk add

  const result = useMemo(() => {
    if (panel === 'template') {
      return { drafts: buildTemplate(sections), errors: [], estimatedEnds: 0 };
    }
    if (panel === 'import' && text.trim()) {
      return parseRundownTable(text, {
        knownNames: [
          ...people.map((p) => p.name),
          ...helpers.map((h) => h.displayName || h.name || '').filter(Boolean),
          ownerNames?.boyName || '',
          ownerNames?.girlName || '',
        ].filter(Boolean),
        resolve: (name) => resolveTypedName(name, helpers, ownerNames),
      });
    }
    return { drafts: [], errors: [], estimatedEnds: 0 };
  }, [panel, sections, text, people, helpers, ownerNames]);

  const fresh = result.drafts.filter((d) => !isDuplicateOf(d, entries));
  const skipped = result.drafts.length - fresh.length;

  const open = (id) => {
    setPanel((p) => (p === id ? null : id));
    setAdded(null);
    setFileError('');
  };
  const close = () => {
    setPanel(null);
    setText('');
    setFileError('');
  };

  const addAll = () => {
    const now = Date.now();
    const items = fresh.map((d, i) => ({
      id: `rd-${now}-${i}`,
      ...d,
      assignedVendorUid: null,
      assignedVendorName: null,
      createdAt: now,
    }));
    onAddMany(items);
    setAdded(items.map((x) => x.id));
    close();
  };

  const readFile = async (file) => {
    setFileError('');
    if (!file) return;
    if (/\.(xlsx?|numbers|ods)$/i.test(file.name)) {
      setFileError('未支援直接讀 Excel 檔。請喺 Excel 揀晒啲格再複製貼上，或者另存做 CSV。');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFileError('檔案太大（上限 1 MB）。');
      return;
    }
    try {
      setText(await file.text());
    } catch {
      setFileError('讀唔到呢個檔案，請試下複製貼上。');
    }
  };

  const tabCls = (on) =>
    `flex-1 min-w-[140px] px-3 py-2 rounded-xl border text-sm font-bold ${
      on
        ? 'border-rose-300 bg-rose-50 text-rose-700'
        : 'border-slate-200 bg-white text-slate-600 hover:border-rose-200'
    }`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-expanded={panel === 'template'}
          onClick={() => open('template')}
          className={tabCls(panel === 'template')}
        >
          📋 套用一般流程範本
        </button>
        <button
          type="button"
          aria-expanded={panel === 'import'}
          onClick={() => open('import')}
          className={tabCls(panel === 'import')}
        >
          📥 由試算表貼上／匯入
        </button>
      </div>

      {added && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 flex items-center gap-3">
          <span className="flex-1">已加入 {added.length} 項流程，每項都可以再改。</span>
          <button
            type="button"
            onClick={() => {
              onRemoveMany(added);
              setAdded(null);
            }}
            className="font-bold underline"
          >
            復原
          </button>
          <button type="button" onClick={() => setAdded(null)} aria-label="關閉">
            ✕
          </button>
        </div>
      )}

      {panel && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          {panel === 'template' ? (
            <div className="space-y-1.5 text-sm text-slate-700">
              {TEMPLATE_SECTIONS.map((s) => (
                <label key={s.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={sections.includes(s.id)}
                    onChange={(e) =>
                      setSections((cur) =>
                        e.target.checked ? [...cur, s.id] : cur.filter((x) => x !== s.id),
                      )
                    }
                  />
                  {s.label}（{s.count} 項）
                </label>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-slate-600 leading-relaxed">
                喺 Excel 或 Google Sheets 揀晒啲格，複製，再貼喺下面。有標題行就會自動對欄：時間、結束、流程、負責人、地點、音樂、備註；「兄弟」「姊妹」呢類角色欄會當做嗰個角色嘅工作。冇標題行就順序當做：時間、標題、負責人、備註。
              </p>
              <textarea
                rows="6"
                aria-label="貼上流程表"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={'時間\t流程\t負責人\t備註\n17:30-18:00\t證婚儀式\t新人\t進場音樂'}
                className="w-full p-2 rounded-lg border border-slate-300 text-xs font-mono bg-white"
              />
              <input
                type="file"
                aria-label="揀 CSV 檔"
                accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                onChange={(e) => {
                  readFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="text-xs"
              />
              {fileError && <p className="text-xs font-bold text-red-600">{fileError}</p>}
            </div>
          )}

          {result.errors.length > 0 && (
            <ul className="text-xs text-red-700 space-y-0.5">
              {result.errors.slice(0, 5).map((e) => (
                <li key={e.line}>
                  第 {e.line} 行唔會加入：{e.reason}
                </li>
              ))}
              {result.errors.length > 5 && <li>另外仲有 {result.errors.length - 5} 行有問題</li>}
            </ul>
          )}
          {result.estimatedEnds > 0 && (
            <p className="text-xs text-amber-700">
              {result.estimatedEnds} 項冇結束時間，已按下一項開始時間估算，請睇下啱唔啱。
            </p>
          )}
          {skipped > 0 && (
            <p className="text-xs text-slate-500">{skipped} 項已經喺流程入面，會略過。</p>
          )}

          {fresh.length > 0 && (
            <div className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-xs text-left">
                <tbody>
                  {fresh.map((d, i) => (
                    <tr key={i} className="border-b border-slate-100 align-top">
                      <td
                        className={`p-2 font-mono whitespace-nowrap ${
                          d.durationMin > LONG_ENTRY_MIN ? 'text-red-600 font-bold' : ''
                        }`}
                      >
                        {d.durationMin > LONG_ENTRY_MIN && '⚠️ '}
                        {d.startTime} → {computeEndHHMM(d.startTime, d.durationMin)}
                      </td>
                      <td className="p-2">{d.title}</td>
                      <td className="p-2 text-slate-500">
                        {d.assignedHelpers.map((h) => h.name).join('、')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={close}
              className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-700"
            >
              取消
            </button>
            <button
              type="button"
              onClick={addAll}
              disabled={fresh.length === 0}
              className="px-3 py-1.5 text-sm rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700 disabled:bg-slate-300"
            >
              加入 {fresh.length} 項
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
