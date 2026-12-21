// VendorProfileEdit.jsx — vendor's own profile manager.
//
// 2026-07-15 — rebuilt so the form actually edits name, description,
// category, service area, years in business, tags, pricing, AND the
// portfolio images. Previously name/description/tags were read-only
// stubs and the save handler wrote to the wrong path
// (artifacts/{appId}/vendors instead of /vendors/{uid}).
//
// Now reads / writes live Firestore at /vendors/{user.uid} via the
// updateMyVendorProfile Cloud Function (which has a strict allow-list
// of editable fields and a vendor claim requirement).
//
// Routing: shown when currentView === 'vendor-profile'. Reachable
// from VendorDashboard via the "管理專頁" CTA in the top-right corner.

import { useUiLang } from '../lib/uiLang';
import { useEffect, useState } from 'react';
import {
  Briefcase,
  Info,
  Save,
  DollarSign,
  AlertCircle,
  Tag,
  X,
  CheckCircle2,
  ArrowLeft,
  Image as ImageIcon,
} from 'lucide-react';
import { httpsCallable } from 'firebase/functions';
import { FREE_PORTFOLIO_LIMIT, portfolioLimit } from '../lib/vendorPlan';
import { functions } from '../lib/firebase';
import {
  formatVendorPriceDraft,
  formatMoney,
  parseFormattedNumber,
} from '../lib/format';
import { VENDOR_CATEGORIES, categoryLabelFor, getVendorCategoryLabel, vendorTradeCategoryEntries } from '../lib/config';
import { PortfolioEditor } from '../components/PortfolioEditor';

const MAX_TAGS = 10;

export function VendorProfileEdit({ vendor, user, onBack, onSaved }) {
  const { t: tx, lang } = useUiLang();
  // Local form state. Initialised from the live vendor doc, then
  // mutated freely without re-fetching.
  const [name, setName] = useState(vendor?.name || '');
  const [description, setDescription] = useState(vendor?.description || '');
  const [category, setCategory] = useState(vendor?.category || '');
  const [subcategory, setSubcategory] = useState(vendor?.subcategory || '');
  const [serviceArea, setServiceArea] = useState(vendor?.serviceArea || '香港');
  const [yearsInBusiness, setYearsInBusiness] = useState(
    vendor?.yearsInBusiness ?? 0,
  );
  const [portfolio, setPortfolio] = useState(
    Array.isArray(vendor?.portfolio) ? vendor.portfolio : [],
  );
  const [tags, setTags] = useState(Array.isArray(vendor?.tags) ? vendor.tags : []);
  const [tagInput, setTagInput] = useState('');
  const [priceMin, setPriceMin] = useState(formatMoney(vendor?.priceMin ?? 0));
  const [priceMax, setPriceMax] = useState(
    vendor?.priceMax === null || vendor?.priceMax === undefined
      ? ''
      : formatMoney(vendor.priceMax),
  );
  const [isOpenEnded, setIsOpenEnded] = useState(vendor?.priceMax === null);
  const [currency, setCurrency] = useState(vendor?.currency || 'HKD');
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(null);
  const [error, setError] = useState(null);

  // Re-hydrate the form if the live vendor doc changes (e.g. uploaded
  // a new photo and the snapshot fires). Only re-fill empty fields
  // so we don't blow away in-progress edits.
  useEffect(() => {
    if (!vendor) return;
    setName((prev) => prev || vendor.name || '');
    setDescription((prev) => prev || vendor.description || '');
    setCategory((prev) => prev || vendor.category || '');
    setSubcategory((prev) => prev || vendor.subcategory || '');
    setServiceArea((prev) => prev || vendor.serviceArea || '香港');
  }, [vendor]);

  const portfolioMax = portfolioLimit(vendor);
  const pricePreview = formatVendorPriceDraft({
    priceMinText: priceMin,
    priceMaxText: priceMax,
    openEnded: isOpenEnded,
    currency,
  });

  const handleAddTag = () => {
    const t = tagInput.trim();
    if (!t) return;
    if (tags.includes(t)) {
      setTagInput('');
      return;
    }
    if (tags.length >= MAX_TAGS) {
      setError(tx(`最多 ${MAX_TAGS} 個標籤`, `Up to ${MAX_TAGS} tags`));
      return;
    }
    setTags([...tags, t]);
    setTagInput('');
  };

  const handleRemoveTag = (idx) => {
    setTags(tags.filter((_, i) => i !== idx));
  };

  const handleSave = async () => {
    setError(null);
    setSavedAt(null);

    // Client-side validation — keep server validation in mind but
    // catch obvious errors here for fast feedback.
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError(tx('商戶名稱至少要有 2 個字', 'Business name needs at least 2 characters'));
      return;
    }
    if (trimmedName.length > 60) {
      setError(tx('商戶名稱最多 60 個字', 'Business name can be at most 60 characters'));
      return;
    }
    if (!category) {
      setError(tx('請選擇分類', 'Choose a category'));
      return;
    }
    if (category && !subcategory) {
      setError(tx('請選擇子分類', 'Choose a subcategory'));
      return;
    }
    const min = parseFormattedNumber(priceMin);
    if (min === null || Number.isNaN(min) || min < 0) {
      setError(tx('請輸入有效嘅起步價', 'Enter a valid starting price'));
      return;
    }
    let max = null;
    if (!isOpenEnded) {
      max = parseFormattedNumber(priceMax);
      if (max === null || Number.isNaN(max)) {
        setError(tx('請輸入有效嘅最高價，或剔選「無上限」', 'Enter a valid maximum price, or tick “No upper limit”'));
        return;
      }
      if (max < min) {
        setError(tx('最高價不能低於起步價', 'Maximum price cannot be below the starting price'));
        return;
      }
    }
    if (portfolio.length > portfolioMax) {
      setError(tx(`作品集最多 ${portfolioMax} 張圖片`, `Up to ${portfolioMax} portfolio photos`));
      return;
    }

    setSaving(true);
    try {
      // updateMyVendorProfile (functions/src/vendors.ts) is a callable
      // that requires the `vendor` custom claim and writes through an
      // allow-list of fields. We pass EVERYTHING editable so the user
      // gets atomic save semantics.
      const fn = httpsCallable(functions, 'updateMyVendorProfile');
      await fn({
        updates: {
          name: trimmedName,
          description: description.trim(),
          category,
          subcategory,
          serviceArea: serviceArea.trim() || '香港',
          yearsInBusiness: Number(yearsInBusiness) || 0,
          portfolio,
          tags: tags.slice(0, MAX_TAGS),
          priceMin: min,
          priceMax: max,
          currency,
          openEnded: Boolean(isOpenEnded),
        },
      });
      setSavedAt(Date.now());
      if (typeof onSaved === 'function') onSaved();
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('[VendorProfileEdit] save failed:', e);
      setError(`${e?.code ? `[${e.code}] ` : ''}${e?.message || tx('儲存失敗', 'Save failed')}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto mt-8 mb-16 animate-in slide-in-from-bottom-4 duration-500">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="bg-emerald-900 p-8 text-white">
          <div className="flex items-center gap-3 mb-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="text-emerald-100 hover:text-white inline-flex items-center gap-1 text-sm"
              >
                <ArrowLeft className="w-4 h-4" />
                {tx('返回接單大堂', 'Back to dashboard')}
              </button>
            )}
          </div>
          <h2 className="text-2xl font-bold flex items-center gap-3">
            <Briefcase className="w-7 h-7 text-emerald-400" /> {tx('商戶專頁管理', 'Manage your page')}
          </h2>
          <p className="text-emerald-100 mt-2 text-sm">
            {tx('完善你的專頁資料及上載最新作品。價格範圍會直接影響 AI 智能配對嘅結果。', 'Complete your page and upload your latest work. Your price range directly affects AI matching.')}
          </p>
        </div>

        <div className="p-8 space-y-8">
          {/* ----- Basic info ----- */}
          <section>
            <h3 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
              <Info className="w-5 h-5 text-emerald-600" /> {tx('基本資料', 'Basic details')}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">
                  {tx('商戶名稱', 'Business name')} <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  maxLength={60}
                  className="w-full p-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-300 outline-none"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={tx('例：Visionary Capture 婚紗攝影', 'e.g. Visionary Capture Wedding Photography')}
                />
                <div className="text-xs text-slate-400 mt-1 text-right">
                  {name.length}/60
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">
                  {tx('服務分類', 'Category')} <span className="text-rose-600">*</span>
                </label>
                {/* Two-column hierarchical picker — same UX as Step2Business in the
                    wizard, so the post-onboarding edit flow stays consistent. */}
                <div className="grid grid-cols-2 gap-2 border border-slate-200 rounded-xl overflow-hidden">
                  {/* Left: top-level categories */}
                  <div className="bg-slate-50 max-h-64 overflow-y-auto">
                    {vendorTradeCategoryEntries().map(([key, top]) => {
                      const isActive = category === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            if (category !== key) {
                              setCategory(key);
                              setSubcategory('');
                            }
                          }}
                          className={`w-full text-left px-3 py-2.5 flex items-center gap-2 text-sm transition-colors border-l-4 ${
                            isActive
                              ? 'bg-white border-emerald-500 text-emerald-700 font-bold'
                              : 'border-transparent hover:bg-slate-100 text-slate-700'
                          }`}
                        >
                          <span className="text-lg leading-none">{top.icon}</span>
                          <span className="flex-1">{categoryLabelFor(top.label, lang)}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Right: sub-services of the selected top */}
                  <div className="bg-white max-h-64 overflow-y-auto">
                    {!VENDOR_CATEGORIES[category] ? (
                      <div className="px-3 py-6 text-xs text-slate-400 text-center">
                        {tx('← 先揀左邊嘅類別', '← Pick a category on the left first')}
                      </div>
                    ) : Object.entries(VENDOR_CATEGORIES[category].subs).length === 0 ? (
                      <div className="px-3 py-6 text-xs text-slate-400 text-center">
                        {tx('呢個類別未有細項', 'This category has no subcategories yet')}
                      </div>
                    ) : (
                      Object.entries(VENDOR_CATEGORIES[category].subs).map(([subKey, subLabel]) => {
                        const isActive = subcategory === subKey;
                        return (
                          <button
                            key={subKey}
                            type="button"
                            onClick={() => setSubcategory(subKey)}
                            className={`w-full text-left px-3 py-2.5 text-sm transition-colors border-l-4 ${
                              isActive
                                ? 'bg-emerald-50 border-emerald-500 text-emerald-700 font-bold'
                                : 'border-transparent hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            {categoryLabelFor(subLabel, lang)}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
                {category && subcategory && (
                  <div className="mt-2 text-xs text-slate-600 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                    ✓ {tx('已選擇：', 'Selected: ')}<strong>{categoryLabelFor(getVendorCategoryLabel(category, subcategory), lang)}</strong>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">
                  {tx('服務地區', 'Service area')}
                </label>
                <input
                  type="text"
                  className="w-full p-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-300 outline-none"
                  value={serviceArea}
                  onChange={(e) => setServiceArea(e.target.value)}
                  placeholder={tx('例：香港 / 九龍 / 新界', 'e.g. Hong Kong Island / Kowloon / New Territories')}
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">
                  {tx('經營年資', 'Years in business')}
                </label>
                <input
                  type="number"
                  min={0}
                  max={99}
                  className="w-full p-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-300 outline-none"
                  value={yearsInBusiness}
                  onChange={(e) => setYearsInBusiness(e.target.value)}
                />
                <div className="text-xs text-slate-400 mt-1">{tx('年', 'years')}</div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-bold text-slate-700 mb-1">
                  {tx('商戶簡介', 'About your business')}
                </label>
                <textarea
                  rows={4}
                  maxLength={500}
                  className="w-full p-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-300 outline-none resize-none"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={tx('介紹你嘅服務風格、過往作品、服務範圍...', 'Describe your style, past work and services...')}
                />
                <div className="text-xs text-slate-400 mt-1 text-right">
                  {description.length}/500
                </div>
              </div>
            </div>
          </section>

          {/* ----- Tags ----- */}
          <section>
            <h3 className="text-lg font-bold text-slate-800 mb-2 flex items-center gap-2">
              <Tag className="w-5 h-5 text-emerald-600" /> {tx('標籤', 'Tags')}
            </h3>
            <p className="text-sm text-slate-500 mb-3">
              {tx('加入風格、地點、特色等關鍵字，方便新人搜尋到你。', 'Add keywords for style, places and features so couples can find you.')}
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder={tx('例：伯大尼、自然唯美', 'e.g. Bethanie, natural')}
                className="flex-1 p-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-300 outline-none"
                disabled={tags.length >= MAX_TAGS}
              />
              <button
                type="button"
                onClick={handleAddTag}
                disabled={tags.length >= MAX_TAGS || !tagInput.trim()}
                className="px-4 py-3 rounded-xl bg-slate-800 text-white font-bold hover:bg-slate-700 disabled:opacity-50"
              >
                {tx('加入', 'Add')}
              </button>
            </div>
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3">
                {tags.map((t, idx) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-full px-3 py-1 text-sm"
                  >
                    #{t}
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(idx)}
                      className="text-emerald-600 hover:text-rose-600"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="text-xs text-slate-400 mt-1">
              {tags.length}/{MAX_TAGS} {tx('個標籤', 'tags')}
            </div>
          </section>

          {/* ----- Portfolio ----- */}
          <section>
            <h3 className="text-lg font-bold text-slate-800 mb-2 flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-emerald-600" /> {tx('作品集圖片', 'Portfolio photos')}
            </h3>
            <p className="text-sm text-slate-500 mb-3">
              {tx('上傳作品相片。建議 6-12 張展示最佳風格。最多 24 張。', 'Upload photos of your work. 6–12 that show your best style is ideal. Up to 24.')}
            </p>
            <PortfolioEditor
              value={portfolio}
              onChange={setPortfolio}
              user={user}
              max={portfolioMax}
            />
            {vendor?.planTier === 'free' && (
              <p className="mt-2 text-xs text-slate-500">
                {tx(`基本版會顯示頭 ${FREE_PORTFOLIO_LIMIT} 項作品，其餘作品會保留。`, `The free plan shows the first ${FREE_PORTFOLIO_LIMIT} items; the rest are kept.`)}
              </p>
            )}
          </section>

          {/* ----- Pricing ----- */}
          <section>
            <h3 className="text-lg font-bold text-slate-800 mb-2 flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-emerald-600" /> {tx('價格範圍', 'Price range')}
              <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                {tx('AI 配對必填', 'Required for AI matching')}
              </span>
            </h3>
            <p className="text-sm text-slate-500 mb-4">
              {tx('設定你提供服務嘅價格範圍。新人嘅 AI 智能配對會優先推薦範圍內含佢哋預算嘅商戶。', 'Set your price range. AI matching recommends vendors whose range includes the couple’s budget first.')}
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">{tx('貨幣', 'Currency')}</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full p-3 rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-300 outline-none"
                >
                  <option value="HKD">{tx('HKD (港幣)', 'HKD')}</option>
                  <option value="USD">{tx('USD (美元)', 'USD')}</option>
                </select>
              </div>

              <div>
                <label htmlFor="vendor-price-min" className="block text-sm font-bold text-slate-700 mb-1">{tx('起步價', 'Starting price')}</label>
                <input
                  id="vendor-price-min"
                  type="text"
                  inputMode="numeric"
                  placeholder={tx('例如 8000', 'e.g. 8000')}
                  className="w-full p-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-300 outline-none"
                  value={priceMin}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^0-9]/g, '');
                    setPriceMin(digits ? Number(digits).toLocaleString('en-US') : '');
                  }}
                />
              </div>

              <div>
                <div className="flex items-center gap-2 mb-1">
                  <label htmlFor="vendor-price-max" className="text-sm font-bold text-slate-700">
                    {tx('最高價', 'Maximum price')}
                  </label>
                  <label className="inline-flex items-center gap-1 text-xs font-normal text-slate-500 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isOpenEnded}
                      onChange={(e) => setIsOpenEnded(e.target.checked)}
                      className="rounded"
                    />
                    {tx('無上限', 'No upper limit')}
                  </label>
                </div>
                <input
                  id="vendor-price-max"
                  type="text"
                  inputMode="numeric"
                  placeholder={isOpenEnded ? tx('無上限', 'No upper limit') : tx('例如 18000', 'e.g. 18000')}
                  disabled={isOpenEnded}
                  className="w-full p-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-300 outline-none disabled:bg-slate-100 disabled:text-slate-400"
                  value={priceMax}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^0-9]/g, '');
                    setPriceMax(digits ? Number(digits).toLocaleString('en-US') : '');
                  }}
                />
              </div>
            </div>

            <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3">
              <DollarSign className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              <div className="text-sm">
                <span className="text-slate-500 mr-2">{tx('客人睇到：', 'Couples see: ')}</span>
                <span className="font-bold text-emerald-800" data-testid="vendor-price-preview" aria-live="polite">
                  {pricePreview}
                </span>
              </div>
            </div>
          </section>

          {/* ----- Feedback ----- */}
          {error && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-start gap-2 text-sm text-rose-700">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                {error}
              </div>
            </div>
          )}
          {savedAt && !error && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2 text-sm text-emerald-700">
              <CheckCircle2 className="w-4 h-4" />
              {tx('已儲存成功', 'Saved')}
            </div>
          )}

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="w-full bg-emerald-600 text-white font-bold py-3.5 rounded-xl hover:bg-emerald-700 transition-colors shadow-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? tx('儲存中…', 'Saving…') : tx('儲存專頁設定', 'Save page settings')}
          </button>
        </div>
      </div>
    </div>
  );
}