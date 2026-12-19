import { compareOffers, formatHkd, hkToday, isCurrent, parseHkd } from './calc.js';

const MAX_COMPARE = 4;
const $ = (id) => document.getElementById(id);
const needInput = $('need');
const state = { seeded: [], chosen: new Set(), own: [] };
let ownSeq = 0;

function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  for (const kid of kids) if (kid !== null && kid !== undefined && kid !== false) node.append(kid);
  return node;
}

function readNeed() {
  const raw = needInput.value.trim();
  const n = Number(raw);
  const ok = /^\d+$/.test(raw) && n >= 1 && n <= 5000;
  needInput.setAttribute('aria-invalid', String(!ok));
  $('need-error').hidden = ok;
  return ok ? n : null;
}

function selectedCount() {
  return state.chosen.size + state.own.filter((o) => o.offer).length;
}

function offerTerms(o) {
  const parts = [`面值 ${formatHkd(o.faceValueCents)}，每張 ${formatHkd(o.priceCents)}`];
  if (o.buy > 0 && o.free > 0) parts.push(`買 ${o.buy} 送 ${o.free}`);
  for (const t of o.tiers ?? []) parts.push(`買滿 ${t.minPaid} 張每張 ${formatHkd(t.priceCents)}`);
  return parts.join('；');
}

function renderOffers() {
  const box = $('offers');
  box.replaceChildren();
  if (!state.seeded.length) {
    box.append(el('p', { class: 'empty' }, '暫時未有已核實而仲有效嘅優惠。你可以喺下面自己輸入價錢比較。'));
    return;
  }
  const full = selectedCount() >= MAX_COMPARE;
  state.seeded.forEach((o, i) => {
    const input = el('input', { type: 'checkbox', checked: state.chosen.has(i), disabled: full && !state.chosen.has(i) });
    input.addEventListener('change', () => {
      if (input.checked) state.chosen.add(i); else state.chosen.delete(i);
      renderOffers();
      renderResult();
    });
    box.append(el('label', { class: 'offer' }, input, el('span', {},
      el('strong', {}, `${o.brand}${o.item ? ` ${o.item}` : ''}`),
      el('span', { class: 'meta' }, offerTerms(o)),
      el('span', { class: 'meta', style: 'display:block' }, `核實日期 ${o.verifiedOn} · 截止 ${o.endsOn}`),
    )));
  });
}

function ownOffer(row) {
  const face = parseHkd(row.face);
  const price = parseHkd(row.price);
  const buy = row.buy === '' ? 0 : Number(row.buy);
  const free = row.free === '' ? 0 : Number(row.free);
  const counts = [buy, free].every((n) => Number.isInteger(n) && n >= 0 && n <= 1000) && (free === 0 || buy > 0);
  if (!face || !price || !counts) return null;
  return { brand: row.name.trim() || '自己輸入', faceValueCents: face, priceCents: price, buy, free, own: true };
}

function field(row, key, label, attrs = {}) {
  const input = el('input', { value: row[key], ...attrs });
  input.addEventListener('input', () => {
    row[key] = input.value;
    row.offer = ownOffer(row);
    $('add-own').disabled = state.own.length >= MAX_COMPARE;
    renderResult();
  });
  return el('label', { class: attrs.wide ? 'wide' : '' }, label, input);
}

function renderOwn() {
  const box = $('own');
  box.replaceChildren();
  state.own.forEach((row, i) => {
    const remove = el('button', { type: 'button', class: 'link remove' }, '刪除呢個');
    remove.addEventListener('click', () => {
      state.own.splice(i, 1);
      renderOwn();
      renderOffers();
      renderResult();
    });
    box.append(el('fieldset', {},
      el('legend', {}, `自己輸入 ${i + 1}`),
      el('div', { class: 'grid' },
        field(row, 'name', '品牌或餅卡名稱', { wide: true, maxLength: 40, autocomplete: 'off' }),
        field(row, 'face', '每張面值（HK$）', { inputMode: 'decimal', placeholder: '例如 120' }),
        field(row, 'price', '每張實際售價（HK$）', { inputMode: 'decimal', placeholder: '例如 98' }),
        field(row, 'buy', '買幾多張…', { inputMode: 'numeric', placeholder: '冇就留空' }),
        field(row, 'free', '…送幾多張', { inputMode: 'numeric', placeholder: '冇就留空' }),
      ),
      remove,
    ));
  });
  $('add-own').disabled = state.own.length >= MAX_COMPARE;
}

function renderResult() {
  const box = $('result');
  box.replaceChildren();
  const need = readNeed();
  const picked = [...state.chosen].sort((a, b) => a - b).map((i) => state.seeded[i])
    .concat(state.own.map((r) => r.offer).filter(Boolean))
    .slice(0, MAX_COMPARE);
  if (!need) return;
  if (!picked.length) {
    box.append(el('p', { class: 'empty' }, '揀一個已核實優惠，或者自己輸入面值同售價，就會見到結果。'));
    return;
  }
  const rows = compareOffers(picked, need);
  const list = el('ul', { class: 'rows' });
  for (const { offer: o, quote: q, cheapest } of rows) {
    const src = o.own
      ? el('p', { class: 'src' }, '你自己輸入嘅價錢')
      : el('p', { class: 'src' }, '來源：', el('a', { href: o.source, target: '_blank', rel: 'noopener noreferrer' }, new URL(o.source).hostname), ` · 核實日期 ${o.verifiedOn} · 截止 ${o.endsOn}`);
    list.append(el('li', { class: cheapest ? 'row best' : 'row' },
      el('div', { class: 'row-head' },
        el('strong', {}, o.brand, cheapest ? el('span', { class: 'tag' }, '平均最平') : null),
        el('span', { class: 'avg' }, formatHkd(q.averageCents), el('small', {}, ' / 張')),
      ),
      el('dl', {},
        el('div', {}, el('dt', {}, '要買'), el('dd', {}, `${q.paid} 張`)),
        el('div', {}, el('dt', {}, '送'), el('dd', {}, `${q.free} 張`)),
        el('div', {}, el('dt', {}, '到手'), el('dd', {}, `${q.vouchers} 張`)),
        el('div', {}, el('dt', {}, '實付'), el('dd', {}, formatHkd(q.payableCents))),
        el('div', {}, el('dt', {}, '總面值'), el('dd', {}, formatHkd(q.valueCents))),
        el('div', {}, el('dt', {}, '慳咗'), el('dd', {}, formatHkd(q.savingCents))),
      ),
      q.vouchers > need ? el('p', { class: 'src' }, `多咗 ${q.vouchers - need} 張：${q.free > 0 && q.paid < need ? '買送後到手比要派嘅多' : '買滿呢個數先有優惠價，總數反而平啲'}。`) : null,
      src,
    ));
  }
  box.append(list);
}

async function loadOffers() {
  try {
    const res = await fetch('/cake-cards/offers.json', { cache: 'no-cache' });
    const data = await res.json();
    const today = hkToday();
    state.seeded = (Array.isArray(data.offers) ? data.offers : []).filter((o) => isCurrent(o, today));
  } catch {
    state.seeded = [];
  }
  state.seeded.slice(0, MAX_COMPARE).forEach((_, i) => state.chosen.add(i));
  renderOffers();
  renderResult();
}

$('add-own').addEventListener('click', () => {
  if (state.own.length >= MAX_COMPARE) return;
  state.own.push({ id: ++ownSeq, name: '', face: '', price: '', buy: '', free: '', offer: null });
  renderOwn();
  $('own').querySelector('fieldset:last-of-type input')?.focus();
});
needInput.addEventListener('input', renderResult);
$('need-form').addEventListener('submit', (e) => e.preventDefault());

renderOwn();
loadOffers();
