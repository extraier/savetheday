import { useMemo, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { parseGuestTable, splitDuplicates } from '../lib/guestImport';
import { TABLE_FILE_ACCEPT, readTableFile } from '../lib/tableFile';

/**
 * 批量匯入嘉賓. Shows every row before anything is saved, leaves out
 * guests already listed unless the couple ticks them, and can be undone
 * right after.
 */
export function GuestBulkImport({ guests, onAddMany, onRemoveMany }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [workbook, setWorkbook] = useState(null); // { file, sheets, at }
  const [fileError, setFileError] = useState('');
  const [forced, setForced] = useState([]); // line numbers of duplicates to add anyway
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(null); // doc ids of the last import

  const result = useMemo(() => parseGuestTable(text), [text]);
  const { fresh, duplicates } = useMemo(
    () => splitDuplicates(result.drafts, guests),
    [result, guests],
  );
  const toAdd = [...fresh, ...duplicates.filter((d) => forced.includes(d.line))];
  const heads = toAdd.reduce((sum, d) => sum + d.headCount, 0);

  const changeText = (value) => {
    setText(value);
    setForced([]);
  };
  const close = () => {
    setOpen(false);
    changeText('');
    setWorkbook(null);
    setFileError('');
  };

  async function readFile(file) {
    if (!file) return;
    setFileError('');
    setWorkbook(null);
    changeText('');
    const read = await readTableFile(file);
    if (read.error) {
      setFileError(read.error);
      return;
    }
    // Open on the sheet that reads best as a guest list.
    const score = read.sheets.map((s) => parseGuestTable(s.text).drafts.length);
    const at = score.indexOf(Math.max(...score));
    if (read.isWorkbook) setWorkbook({ file: file.name, sheets: read.sheets, at });
    changeText(read.sheets[at].text);
  }

  // Both callbacks show their own error and return nothing on failure,
  // so the preview (or the undo) stays on screen for another try.
  async function run(action) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }
  const addAll = () => run(async () => {
    const ids = await onAddMany(toAdd);
    if (!ids) return;
    setAdded(ids);
    close();
  });
  const undo = () => run(async () => {
    if (await onRemoveMany(added)) setAdded(null);
  });

  return (
    <div className="mb-6 space-y-3" data-testid="guest-import">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => { if (open) close(); else { setOpen(true); setAdded(null); } }}
        className="min-h-11 px-4 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-bold flex items-center gap-2 hover:bg-slate-50"
      >
        <FileSpreadsheet className="w-4 h-4" /> 批量匯入嘉賓（Excel／貼上）
      </button>

      {added && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 flex items-center gap-3">
          <span className="flex-1">已加入 {added.length} 個嘉賓。</span>
          <button type="button" disabled={busy} onClick={undo} className="min-h-9 px-2 font-bold underline">復原</button>
          <button type="button" onClick={() => setAdded(null)} aria-label="關閉" className="min-h-9 px-2">✕</button>
        </div>
      )}

      {open && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <p className="text-sm text-slate-600">
            揀 Excel（.xlsx）或 CSV 檔，或者喺 Excel／Google Sheets 複製啲格再貼喺下面。檔案只會喺你部機度讀取，唔會上載。
            有標題行會自動對欄：姓名、電話、電郵、組別、人數。冇標題行就當係呢個次序。
          </p>
          <input
            type="file"
            aria-label="揀 Excel 或 CSV 檔"
            accept={TABLE_FILE_ACCEPT}
            onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ''; }}
            className="text-sm max-w-full"
          />
          {workbook && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              <span className="font-bold break-all">{workbook.file}</span>
              {workbook.sheets.length > 1 && (
                <select
                  aria-label="工作表"
                  value={workbook.at}
                  onChange={(e) => {
                    const at = Number(e.target.value);
                    setWorkbook({ ...workbook, at });
                    changeText(workbook.sheets[at].text);
                  }}
                  className="p-2 rounded-lg border border-slate-300 bg-white"
                >
                  {workbook.sheets.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}
                </select>
              )}
            </div>
          )}
          <textarea
            rows={6}
            aria-label="貼上嘉賓名單"
            value={text}
            onChange={(e) => changeText(e.target.value)}
            placeholder={'姓名\t電話\t電郵\t組別\t人數\n陳大文\t91234567\tchan@example.com\t男家親戚\t2'}
            className="w-full p-2 rounded-lg border border-slate-300 text-sm font-mono placeholder:text-slate-500"
          />
          {fileError && <p role="alert" className="text-sm font-bold text-red-700">{fileError}</p>}

          {result.errors.length > 0 && (
            <details open={result.errors.length <= 5} className="text-sm text-red-700">
              <summary className="font-bold cursor-pointer">{result.errors.length} 行有問題，唔會加入</summary>
              <ul className="mt-1 space-y-0.5 max-h-40 overflow-auto">
                {result.errors.map((e) => <li key={e.line}>第 {e.line} 行：{e.reason}</li>)}
              </ul>
            </details>
          )}
          {result.ignoredColumns.length > 0 && (
            <p className="text-sm text-amber-800">以下欄冇讀取：{result.ignoredColumns.join('、')}</p>
          )}

          {duplicates.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-bold">{duplicates.length} 行似乎已經喺名單或者重複，會略過。想照加就剔選：</p>
              <ul className="mt-1 max-h-40 overflow-auto">
                {duplicates.map((d) => (
                  <li key={d.line}>
                    <label className="flex items-center gap-2 min-h-9">
                      <input
                        type="checkbox"
                        checked={forced.includes(d.line)}
                        onChange={(e) => setForced(e.target.checked
                          ? [...forced, d.line]
                          : forced.filter((line) => line !== d.line))}
                      />
                      <span className="min-w-0 break-words">{[d.name, d.phone, d.email].filter(Boolean).join(' · ')}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {toAdd.length > 0 && (
            <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full text-sm text-left" data-testid="guest-import-preview">
                <thead className="sticky top-0 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="p-2">姓名</th><th className="p-2">聯絡</th>
                    <th className="p-2">組別</th><th className="p-2 text-right whitespace-nowrap">人數</th>
                  </tr>
                </thead>
                <tbody>
                  {toAdd.map((d) => (
                    <tr key={d.line} className="border-t border-slate-100 align-top">
                      <td className="p-2 min-w-20 font-bold text-slate-800">{d.name}</td>
                      <td className="p-2 text-slate-600 break-all">
                        {d.phone && <div>{d.phone}</div>}
                        {d.email && <div>{d.email}</div>}
                      </td>
                      <td className="p-2 text-slate-600">{d.group}</td>
                      <td className="p-2 text-right tabular-nums">{d.headCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            {toAdd.length > 0 && <span className="mr-auto text-sm text-slate-600">共 {heads} 位</span>}
            <button type="button" onClick={close} className="min-h-11 px-4 text-sm rounded-lg border border-slate-300 text-slate-700">取消</button>
            <button
              type="button"
              onClick={addAll}
              disabled={busy || toAdd.length === 0}
              className="min-h-11 px-4 text-sm rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-600"
            >
              {busy ? '處理中…' : `加入 ${toAdd.length} 個嘉賓`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
