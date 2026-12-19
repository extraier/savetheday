import { useMemo, useState } from 'react';
import { SUPPLY_TEMPLATE_ZONES, buildSupplyTemplate } from '../../lib/supplyTemplate';
import { freshSupplies, parseSupplyTable } from '../../lib/supplyImport';
import { TABLE_FILE_ACCEPT, readTableFile } from '../../lib/tableFile';

const EMPTY = { drafts: [], errors: [] };

/**
 * 套用物資範本 and 匯入. Both preview every item first, skip items already
 * on the list, never change existing items, and can be undone right after.
 */
export function SupplyBulkTools({ items = [], categoryLabel = (c) => c, onAddMany, onRemoveMany }) {
  const [panel, setPanel] = useState(null); // null | 'template' | 'import'
  const [zones, setZones] = useState(SUPPLY_TEMPLATE_ZONES.map((z) => z.id));
  const [text, setText] = useState('');
  const [fileError, setFileError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [added, setAdded] = useState(null);

  const result = useMemo(() => {
    if (panel === 'template') return { drafts: buildSupplyTemplate(zones), errors: [] };
    if (panel === 'import' && text.trim()) return parseSupplyTable(text);
    return EMPTY;
  }, [panel, zones, text]);

  const fresh = freshSupplies(result.drafts, items);
  const skipped = result.drafts.length - fresh.length;

  const toggle = (id) => {
    setPanel((p) => (p === id ? null : id));
    setAdded(null);
    setFileError('');
    setSaveError('');
  };
  const close = () => {
    setPanel(null);
    setText('');
    setFileError('');
  };

  async function addAll() {
    const now = Date.now();
    const rows = fresh.map((d, i) => ({
      id: `rs-${now}-${i}`,
      ...d,
      checked: false,
      assignedHelpers: [],
      assignedVendorUid: null,
      assignedVendorName: null,
      createdAt: now + i,
    }));
    setBusy(true);
    setSaveError('');
    try {
      await onAddMany(rows);
      setAdded(rows.map((r) => r.id));
      close();
    } catch {
      setSaveError('未能加入，請再試一次。冇任何物資被改動。');
    } finally {
      setBusy(false);
    }
  }

  async function undo() {
    setBusy(true);
    try {
      await onRemoveMany(added);
      setAdded(null);
    } catch {
      setSaveError('未能復原，請再試一次。');
    } finally {
      setBusy(false);
    }
  }

  async function readFile(file) {
    setFileError('');
    if (!file) return;
    const read = await readTableFile(file);
    if (read.error) {
      setFileError(read.error);
      return;
    }
    const score = read.sheets.map((s) => parseSupplyTable(s.text).drafts.length);
    setText(read.sheets[score.indexOf(Math.max(...score))].text);
  }

  const tabCls = (on) =>
    `flex-1 min-w-[140px] px-3 py-2 rounded-xl border text-sm font-bold ${
      on ? 'border-rose-300 bg-rose-50 text-rose-700' : 'border-slate-200 bg-white text-slate-600 hover:border-rose-200'
    }`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-expanded={panel === 'template'} onClick={() => toggle('template')} className={tabCls(panel === 'template')}>
          📋 套用物資範本
        </button>
        <button type="button" aria-expanded={panel === 'import'} onClick={() => toggle('import')} className={tabCls(panel === 'import')}>
          📥 匯入 Excel／貼上
        </button>
      </div>

      {added && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 flex items-center gap-3">
          <span className="flex-1">已加入 {added.length} 項物資，每項都可以再改。</span>
          <button type="button" onClick={undo} disabled={busy} className="font-bold underline">復原</button>
          <button type="button" onClick={() => setAdded(null)} aria-label="關閉">✕</button>
        </div>
      )}
      {saveError && <p role="alert" className="text-sm text-rose-700">{saveError}</p>}

      {panel && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          {panel === 'template' ? (
            <fieldset className="space-y-1.5 text-sm text-slate-700">
              <legend className="text-xs text-slate-600 mb-1">揀要加入嘅區域，加入後每項都可以改或者刪。</legend>
              {SUPPLY_TEMPLATE_ZONES.map((z) => (
                <label key={z.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={zones.includes(z.id)}
                    onChange={(e) => setZones((cur) => (e.target.checked ? [...cur, z.id] : cur.filter((x) => x !== z.id)))}
                  />
                  {z.label}（{z.items.length} 項）
                </label>
              ))}
            </fieldset>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-slate-600 leading-relaxed">
                揀一個 Excel（.xlsx）或 CSV 檔，或者喺 Excel／Google Sheets 複製啲格再貼喺下面。檔案只會喺你部機度讀取，唔會上載。有標題行就自動對欄：物品、數量、分類、負責人、放喺邊、備註；幾個區並排嘅表（第一行係區名，第二行係「物品」）都讀得。冇標題行就順序當做：物品、數量、分類、負責人、放喺邊、備註。
              </p>
              <input
                type="file"
                aria-label="揀 Excel 或 CSV 檔"
                accept={TABLE_FILE_ACCEPT}
                onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ''; }}
                className="text-xs"
              />
              <textarea
                rows="6"
                aria-label="貼上物資表"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={'物品\t數量\t分類\t負責人\t放喺邊\n回禮福袋\t120 個\t婚宴場地\t阿明\t紅色篋'}
                className="w-full p-2 rounded-lg border border-slate-300 text-xs font-mono bg-white"
              />
              {fileError && <p className="text-xs font-bold text-red-600">{fileError}</p>}
            </div>
          )}

          {result.errors.length > 0 && (
            <ul className="text-xs text-red-700 space-y-0.5">
              {result.errors.slice(0, 5).map((e, i) => (
                <li key={i}>第 {e.line} 行唔會加入：{e.reason}</li>
              ))}
              {result.errors.length > 5 && <li>另外仲有 {result.errors.length - 5} 行有問題</li>}
            </ul>
          )}
          {skipped > 0 && <p className="text-xs text-slate-600">{skipped} 項已經喺清單入面，會略過。</p>}

          {fresh.length > 0 && (
            <div className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-xs text-left">
                <tbody>
                  {fresh.map((d, i) => (
                    <tr key={i} className="border-b border-slate-100 align-top">
                      <td className="p-2 whitespace-nowrap text-slate-600">{categoryLabel(d.category)}</td>
                      <td className="p-2">{d.label}{d.qty && ` × ${d.qty}`}</td>
                      <td className="p-2 text-slate-600">{[d.assignedToName, d.location].filter(Boolean).join(' · ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={close} className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-700">取消</button>
            <button
              type="button"
              onClick={addAll}
              disabled={busy || fresh.length === 0}
              className="px-3 py-1.5 text-sm rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700 disabled:bg-slate-300"
            >
              {busy ? '加入中…' : `加入 ${fresh.length} 項`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
