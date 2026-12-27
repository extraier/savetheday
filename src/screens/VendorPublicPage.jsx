import { useCallback, useEffect, useState } from 'react';
import { normalizeLiveVendor } from '../lib/vendorPure';
import { getVendorCategoryLabel } from '../lib/config';

async function fetchVendor(id) {
  const [{ db }, { doc, getDoc }] = await Promise.all([
    import('../lib/firebaseDb'),
    import('firebase/firestore'),
  ]);
  const snap = await getDoc(doc(db, 'vendors', id));
  return snap.exists() ? normalizeLiveVendor(snap.id, snap.data()) : null;
}

/**
 * Public merchant page (/shop/<id>), linked from the approval email. No login
 * needed. Only approved merchants show, and never their phone or email.
 */
export default function VendorPublicPage({ vendorId, load = fetchVendor }) {
  const [state, setState] = useState({ status: 'loading', vendor: null });

  const open = useCallback(async () => {
    setState({ status: 'loading', vendor: null });
    try {
      const vendor = await load(vendorId);
      setState({ status: vendor ? 'ready' : 'gone', vendor });
    } catch {
      setState({ status: 'offline', vendor: null });
    }
  }, [load, vendorId]);

  useEffect(() => { open(); }, [open]);

  const { status, vendor } = state;
  useEffect(() => {
    if (!vendor) return undefined;
    const before = document.title;
    document.title = `${vendor.name} | Save The Day`;
    return () => { document.title = before; };
  }, [vendor]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <header className="border-b border-slate-200 bg-white px-4 py-3">
        <a href="/" className="mx-auto block max-w-3xl font-black text-slate-900">Save The Day</a>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">
        {status === 'loading' && <p className="py-16 text-center text-slate-500">載入緊…</p>}
        {status === 'gone' && (
          <p className="rounded-2xl bg-white p-8 text-center text-slate-600">搵唔到呢個商戶專頁，可能未公開或者已經停用。</p>
        )}
        {status === 'offline' && (
          <div className="rounded-2xl bg-white p-8 text-center text-slate-600">
            <p>暫時載入唔到，請檢查網絡。</p>
            <button type="button" onClick={open} className="mt-4 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white">再試</button>
          </div>
        )}
        {status === 'ready' && <Profile vendor={vendor} />}
      </main>
    </div>
  );
}

function Profile({ vendor }) {
  const [cover, ...photos] = vendor.portfolio;
  const area = [vendor.serviceAreaCity, vendor.serviceAreaDistrict].filter(Boolean).join(' ');
  return (
    <article>
      {cover && (
        <img src={cover} alt={`${vendor.name} 封面作品`} className="aspect-[3/2] w-full rounded-2xl bg-slate-200 object-cover" />
      )}
      <h1 className="mt-5 break-words text-2xl font-black text-slate-900">{vendor.name}</h1>
      <p className="mt-1 text-sm text-slate-600">
        {[getVendorCategoryLabel(vendor.category, vendor.subcategory || undefined), area].filter(Boolean).join(' · ')}
      </p>
      <p className="mt-4 text-sm text-slate-600">
        參考起步價 <span className="ml-1 text-lg font-black text-slate-900">{vendor.price}</span>
      </p>
      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-5">
        <p className="text-sm leading-relaxed text-slate-700">想查詢報價或者檔期？登入或者免費註冊 Save The Day，喺商戶指南搵「{vendor.name}」。</p>
        <a href="/" className="mt-3 inline-block rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white">登入或註冊</a>
      </div>
      {vendor.description && (
        <p className="mt-6 whitespace-pre-line break-words leading-relaxed text-slate-700">{vendor.description}</p>
      )}
      {photos.length > 0 && (
        <section className="mt-8">
          <h2 className="text-lg font-bold text-slate-900">作品</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((src, i) => (
              <img key={src} src={src} alt={`${vendor.name} 作品 ${i + 2}`} loading="lazy" className="aspect-square w-full rounded-xl bg-slate-200 object-cover" />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
