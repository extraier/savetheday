/**
 * Pure text for the admin Telegram alerts sent when a couple asks for
 * something only the admin can approve. Only what the admin needs to
 * review: wedding name, what was asked, the link.
 */

const UNLOCK_LABELS: Record<string, string> = {
  'custom-template': '自訂電子喜帖',
  'permanent-archive': '永久保存',
  'storage-500mb': '+500MB',
  'watermark-removed': '移除浮水印',
  premium: 'Premium',
  bundle: 'Premium',
};

const METHOD_LABELS: Record<string, string> = { payme: 'PayMe', fps: 'FPS' };

const clip = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

const httpsOnly = (value: unknown): string => {
  const s = clip(value, 500);
  return s.startsWith('https://') ? s : '';
};

const label = (value: unknown): string => {
  const key = clip(value, 40);
  return UNLOCK_LABELS[key] || key || '未知';
};

const money = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

export const ADMIN_HINT = '去 savetheday.io → Admin → 審批隊列';

export function socialProofAlert(proof: Record<string, unknown>, eventName: string): string {
  const lines = ['🆕 IG/FB 免費解鎖申請', `解鎖：${label(proof.unlockType)}`, `婚禮：${eventName || '（未揀）'}`];
  const post = httpsOnly(proof.postUrl);
  if (post) lines.push(`連結：${post}`);
  if (httpsOnly(proof.screenshotUrl)) lines.push('有附截圖');
  lines.push(ADMIN_HINT);
  return lines.join('\n');
}

export function paymentReceiptAlert(receipt: Record<string, unknown>, eventName: string): string {
  const amount = money(receipt.amount);
  const expected = money(receipt.expectedAmount);
  const method = clip(receipt.paymentMethod, 20);
  const lines = [
    '💰 新付款收據',
    `項目：${label(receipt.unlockType)}`,
    `婚禮：${eventName || '（未揀）'}`,
    `金額：${amount === null ? '未填' : `HK$${amount}`}${
      expected !== null && amount !== expected ? `（應收 HK$${expected}）` : ''
    }`,
    `付款方式：${METHOD_LABELS[method] || method || '未填'}`,
  ];
  const ref = clip(receipt.reference, 80);
  if (ref) lines.push(`參考編號：${ref}`);
  lines.push(ADMIN_HINT);
  return lines.join('\n');
}

export const VENDOR_ADMIN_HINT = '去 savetheday.io → Admin → 🛍️ 商戶控制台（篩「待審批」）';

export function vendorApplicationAlert(vendor: Record<string, unknown>): string {
  const lines = ['🏪 新商戶申請', `名稱：${clip(vendor.name, 80) || '（冇填）'}`];
  const category = [clip(vendor.category, 40), clip(vendor.subcategory, 40)].filter(Boolean).join(' · ');
  if (category) lines.push(`類別：${category}`);
  const area = Array.isArray(vendor.serviceArea)
    ? vendor.serviceArea.map((a) => clip(a, 20)).filter(Boolean).slice(0, 5).join('、')
    : clip(vendor.serviceArea, 60);
  if (area) lines.push(`服務地區：${area}`);
  const min = money(vendor.priceMin);
  const max = money(vendor.priceMax);
  if (min !== null || max !== null) lines.push(`價錢：HK$${min ?? '?'}–${max ?? (vendor.openEnded ? '以上' : '?')}`);
  const photos = Array.isArray(vendor.portfolio) ? vendor.portfolio.length : 0;
  lines.push(`作品相：${photos} 張`);
  if (typeof vendor.originalSlug === 'string' && vendor.originalSlug) lines.push('（認領咗預設商戶專頁）');
  lines.push(VENDOR_ADMIN_HINT);
  return lines.join('\n');
}
