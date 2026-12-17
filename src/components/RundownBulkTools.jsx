import { useCallback, useMemo, useState } from 'react';
import { computeEndHHMM, LONG_ENTRY_MIN, resolveTypedName } from '../lib/rundownPure';
import { isDuplicateOf, parseRundownTable } from '../lib/rundownImport';
import { TEMPLATE_SECTIONS, buildTemplate } from '../lib/rundownTemplate';

const MAX_TEXT_BYTES = 1024 * 1024;
const MAX_XLSX_BYTES = 5 * 1024 * 1024;
const EMPTY = { drafts: [], errors: [], estimatedEnds: 0, ignoredColumns: [] };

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
  const [workbook, setWorkbook] = useState(null); // { file, sheets: [{ name, text }], at }
  const [added, setAdded] = useState(null); // ids of the last bulk add

  const parse = useCallback(
    (source) =>
      parseRundownTable(source, {
        knownNames: [
          ...people.map((p) => p.name),
          ...helpers.map((h) => h.displayName || h.name || ''),
          ownerNames?.boyName || '',
          ownerNames?.girlName || '',
        ].filter(Boolean),
        resolve: (name) => resolveTypedName(name, helpers, ownerNames),
      }),
    [people, helpers, ownerNames],
  );

  const result = useMemo(() => {
    if (panel === 'template') {
      return { ...EMPTY, drafts: buildTemplate(sections, (n) => resolveTypedName(n, [], ownerNames)) };
    }
    if (panel === 'import' && text.trim()) {
      return parse(text);
    }
    return EMPTY;
  }, [panel, sections, text, parse, ownerNames]);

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
    setWorkbook(null);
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

  // An Excel sheet becomes the same text a copy and paste would give,
  // so both routes share one parser, one preview and one undo.
  const readWorkbook = async (file) => {
    const { readXlsx, rowsToTsv } = await import('../lib/xlsxRead');
    const sheets = readXlsx(new Uint8Array(await file.arrayBuffer()))
      .filter((s) => s.rows.some((r) => r.some(Boolean)))
      .map((s) => ({ name: s.name, text: rowsToTsv(s.rows) }));
    if (sheets.length === 0) {
      setFileError('呢個 Excel 檔冇內容。');
      return;
    }
    // Open on the sheet that reads best as a rundown.
    const score = sheets.map((s) => parse(s.text).drafts.length);
    const at = score.indexOf(Math.max(...score));
    setWorkbook({ file: file.name, sheets, at });
    setText(sheets[at].text);
  };

  const readFile = async (file) => {
    setFileError('');
    if (!file) return;
    setWorkbook(null);
    setText('');
    const isXlsx = /\.xls[xm]$/i.test(file.name);
    if (!isXlsx && /\.(xls|xlsb|numbers|ods)$/i.test(file.name)) {
      setFileError('未支援呢種檔案。請另存做 .xlsx 或 CSV，或者直接複製貼上。');
      return;
    }
    if (file.size > (isXlsx ? MAX_XLSX_BYTES : MAX_TEXT_BYTES)) {
      setFileError(`檔案太大（上限 ${isXlsx ? 5 : 1} MB）。`);
      return;
    }
    try {
      if (isXlsx) await readWorkbook(file);
      else setText(await file.text());
    } catch {
      setFileError(
        isXlsx
          ? '讀唔到呢個 Excel 檔（可能有密碼或者損壞）。請試下複製貼上。'
          : '讀唔到呢個檔案，請試下複製貼上。',
      );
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
          📥 匯入 Excel／貼上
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
                揀一個 Excel（.xlsx）或 CSV 檔，或者喺 Excel／Google Sheets 複製啲格再貼喺下面。檔案只會喺你部機度讀取，唔會上載。有標題行就會自動對欄：時間、結束、流程、負責人、地點、音樂、備註；「兄弟」「姊妹」呢類角色欄會當做嗰個角色嘅工作。冇標題行就順序當做：時間、標題、負責人、備註。
              </p>
              <input
                type="file"
                aria-label="揀 Excel 或 CSV 檔"
                accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                onChange={(e) => {
                  readFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="text-xs"
              />
              {workbook && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                  <span className="font-bold break-all">📄 {workbook.file}</span>
                  {workbook.sheets.length > 1 && (
                    <select
                      aria-label="工作表"
                      value={workbook.at}
                      onChange={(e) => {
                        const at = Number(e.target.value);
                        setWorkbook((w) => ({ ...w, at }));
                        setText(workbook.sheets[at].text);
                      }}
                      className="p-1.5 rounded-lg border border-slate-300 bg-white"
                    >
                      {workbook.sheets.map((s, i) => (
                        <option key={s.name} value={i}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
              <textarea
                rows="6"
                aria-label="貼上流程表"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={'時間\t流程\t負責人\t備註\n17:30-18:00\t證婚儀式\t新人\t進場音樂'}
                className="w-full p-2 rounded-lg border border-slate-300 text-xs font-mono bg-white"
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
          {result.ignoredColumns.length > 0 && (
            <p className="text-xs text-amber-700">
              以下欄冇讀取：{result.ignoredColumns.join('、')}
            </p>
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
