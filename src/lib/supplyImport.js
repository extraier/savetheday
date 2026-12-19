import { splitTable } from './rundownImport';

export const MAX_SUPPLY_ROWS = 450;

const HEADINGS = {
  label: ['物品', '物資', '名稱', '項目', 'item', 'name'],
  category: ['分類', '類別', '區', '分區', '地點', 'zone', 'category'],
  qty: ['數量', 'qty', 'quantity'],
  assignedToName: ['負責人', '負責', '保管人', 'owner', 'holder'],
  location: ['放喺邊', '邊個篋', '位置', '存放', '行李篋', 'location', 'bag'],
  notes: ['備註', 'notes', 'note', 'remarks'],
};

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');

function fieldFor(heading) {
  const h = norm(heading);
  if (!h) return null;
  for (const [field, names] of Object.entries(HEADINGS)) {
    if (names.some((n) => h === n || h.includes(n))) return field;
  }
  return null;
}

const draft = (fields) => ({
  label: (fields.label || '').slice(0, 120),
  qty: (fields.qty || '').slice(0, 40),
  category: (fields.category || '').slice(0, 40) || 'other',
  assignedToName: (fields.assignedToName || '').slice(0, 60),
  location: (fields.location || '').slice(0, 60),
  notes: (fields.notes || '').slice(0, 280),
});

const KNOWN_ZONES = ['女家', '男家', '證婚場地', '婚宴場地', '婚宴後'];

/** 「教堂 / 婚姻登記處 / 證婚場地」 → 證婚場地, 「婚宴後回家 / 酒店」 → 婚宴後. */
export function zoneName(heading) {
  const parts = String(heading).split('/').map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    const known = KNOWN_ZONES.find((z) => part.startsWith(z));
    if (known) return known;
  }
  return parts.join(' / ').slice(0, 40) || 'other';
}

// A sheet laid out as zones side by side: row 1 names the zones, row 2
// repeats 物品 / 負責人 … under each one.
function readZoneColumns(rows) {
  const [top, second] = rows;
  const starts = (second || []).flatMap((cell, i) => (fieldFor(cell) === 'label' ? [i] : []));
  if (starts.length < 2) return null;
  const blocks = starts.map((start, n) => {
    const end = starts[n + 1] ?? second.length;
    const columns = {};
    for (let i = start; i < end; i++) {
      const field = fieldFor(second[i]);
      if (field && field !== 'category' && !(field in columns)) columns[field] = i;
    }
    const zone = zoneName(top.slice(start, end).find(Boolean) || '');
    return { zone, columns };
  });
  const drafts = [];
  for (const { zone, columns } of blocks) {
    for (const row of rows.slice(2)) {
      const fields = Object.fromEntries(Object.entries(columns).map(([f, i]) => [f, row[i] || '']));
      if (fields.label) drafts.push(draft({ ...fields, category: zone }));
    }
  }
  return drafts;
}

/**
 * Read pasted cells or a CSV into 物資 drafts. With a heading row the
 * columns are matched by name; without one they are read as
 * 物品, 數量, 分類, 負責人, 放喺邊, 備註.
 */
export function parseSupplyTable(input) {
  const rows = splitTable(input).filter((r) => r.some(Boolean));
  if (rows.length === 0) return { drafts: [], errors: [] };
  const zoned = readZoneColumns(rows);
  let drafts;
  const errors = [];
  if (zoned) {
    drafts = zoned;
  } else {
    const mapped = rows[0].map(fieldFor);
    const hasHeading = mapped.includes('label');
    const columns = hasHeading
      ? mapped
      : ['label', 'qty', 'category', 'assignedToName', 'location', 'notes'];
    drafts = [];
    rows.slice(hasHeading ? 1 : 0).forEach((row, i) => {
      const fields = {};
      columns.forEach((field, c) => {
        if (field && row[c] && !fields[field]) fields[field] = row[c];
      });
      if (!fields.label) {
        errors.push({ line: i + (hasHeading ? 2 : 1), reason: '冇物品名稱' });
        return;
      }
      drafts.push(draft(fields));
    });
  }
  if (drafts.length > MAX_SUPPLY_ROWS) {
    errors.push({ line: MAX_SUPPLY_ROWS + 1, reason: `一次最多 ${MAX_SUPPLY_ROWS} 項，其餘未讀` });
    drafts = drafts.slice(0, MAX_SUPPLY_ROWS);
  }
  return { drafts, errors };
}

const key = (item) => `${norm(item.category || 'other')}|${norm(item.label)}`;

/** Drafts not already in the list (same name in the same category), each once. */
export function freshSupplies(drafts, existing) {
  const seen = new Set((existing || []).map(key));
  return drafts.filter((d) => {
    const k = key(d);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
