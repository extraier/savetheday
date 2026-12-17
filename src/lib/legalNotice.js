// Paths the product already links to. The text for /privacy and
// /vendor-terms is in legalText.js. /terms and /tos have none yet.
// public/privacy.html was a FoodSwipe HK policy and
// is not used here.

const PAGES = {
  privacy: { zh: '私隱政策', en: 'Privacy policy' },
  terms: { zh: '條款', en: 'Terms' },
  tos: { zh: '條款', en: 'Terms' },
  'vendor-terms': { zh: '商戶服務條款', en: 'Vendor terms' },
};

export function legalNoticeKey(pathname) {
  const path = String(pathname || '').split('?')[0].replace(/\/+$/, '') || '/';
  const key = path.replace(/^\//, '');
  return Object.prototype.hasOwnProperty.call(PAGES, key) ? key : null;
}

export function legalNoticeTitle(key) {
  return PAGES[key] || null;
}
