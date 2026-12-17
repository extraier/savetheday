// Reads a spreadsheet or text file picked by the couple into the same
// text a copy and paste would give. Runs on the device; nothing is
// uploaded. Shared by the rundown and guest imports.

const MAX_TEXT_BYTES = 1024 * 1024;
const MAX_XLSX_BYTES = 5 * 1024 * 1024;

export const TABLE_FILE_ACCEPT =
  '.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain';

/**
 * Returns { sheets: [{ name, text }], isWorkbook } or { error } with
 * text to show the couple.
 */
export async function readTableFile(file) {
  const isWorkbook = /\.xls[xm]$/i.test(file.name);
  if (!isWorkbook && /\.(xls|xlsb|numbers|ods)$/i.test(file.name)) {
    return { error: '未支援呢種檔案。請另存做 .xlsx 或 CSV，或者直接複製貼上。' };
  }
  if (file.size > (isWorkbook ? MAX_XLSX_BYTES : MAX_TEXT_BYTES)) {
    return { error: `檔案太大（上限 ${isWorkbook ? 5 : 1} MB）。` };
  }
  try {
    if (!isWorkbook) return { isWorkbook, sheets: [{ name: file.name, text: await file.text() }] };
    const { readXlsx, rowsToTsv } = await import('./xlsxRead');
    const sheets = readXlsx(new Uint8Array(await file.arrayBuffer()))
      .filter((s) => s.rows.some((r) => r.some(Boolean)))
      .map((s) => ({ name: s.name, text: rowsToTsv(s.rows) }));
    return sheets.length > 0 ? { isWorkbook, sheets } : { error: '呢個 Excel 檔冇內容。' };
  } catch {
    return {
      error: isWorkbook
        ? '讀唔到呢個 Excel 檔（可能有密碼或者損壞）。請試下複製貼上。'
        : '讀唔到呢個檔案，請試下複製貼上。',
    };
  }
}
