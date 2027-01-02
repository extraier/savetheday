import { $, chips, copyButton, el } from '/tools/ui.js';
import { ANIMALS, animalOfYear, dayInfo, goodDays, hkToday, noticeWindow } from '/lucky-date/calc.js';

const today = hkToday();
const short = (day) => `${Number(day.slice(0, 4))}年${Number(day.slice(5, 7))}月${Number(day.slice(8))}日`;
let data;

const avoid = () => [...document.querySelectorAll('[name=animal]:checked')].map((box) => Number(box.value));

function noticeText(day) {
  const { first, last } = noticeWindow(day);
  if (last < today) return '當日註冊嘅話，交通知書嘅最後日子已經過咗';
  return `當日註冊嘅話，交通知書：${short(first)}至${first.slice(0, 4) === last.slice(0, 4) ? short(last).slice(5) : short(last)}`;
}

function card(info) {
  const rest = info.weekday === 0 || info.weekday === 6 || info.holiday;
  const text = `${short(info.day)}（${info.weekText}）\n${info.lunar}・${info.stemBranch}日\n沖${ANIMALS[info.clash]}\n${noticeText(info.day)}\n\n用 Save The Day 擇日工具搵：savetheday.io/lucky-date\n只供參考`;
  return el('li', { className: 'item day' },
    el('div', {}, el('div', { className: 'num', textContent: Number(info.day.slice(8)) }),
      el('div', { className: rest ? 'wk rest' : 'wk', textContent: info.weekText })),
    el('div', {},
      el('h3', { textContent: `${info.lunar}，${info.stemBranch}日` }),
      el('p', { className: 'meta', textContent: `沖${ANIMALS[info.clash]}${info.holiday ? `，公眾假期：${info.holiday}` : ''}` }),
      ...info.notes.map((note) => el('span', { className: 'note', textContent: note })),
      el('p', { className: 'meta', textContent: noticeText(info.day) }),
      el('div', { className: 'foot' }, copyButton(text, '複製呢日'))));
}

function render() {
  const month = $('month').value;
  const picked = avoid();
  const days = goodDays(data, month, { avoid: picked, restOnly: $('rest').checked, from: today });
  $('count').textContent = days.length
    ? `${Number(month.slice(0, 4))}年${Number(month.slice(5))}月有 ${days.length} 日${picked.length ? `，已避開沖${picked.map((a) => ANIMALS[a]).join('、')}` : ''}`
    : '';
  $('days').replaceChildren(...days.map(card));
  $('none').hidden = days.length > 0;
  $('prev').disabled = $('month').selectedIndex === 0;
  $('next').disabled = $('month').selectedIndex === $('month').options.length - 1;
  $('no-holidays').hidden = data.holidayYears.includes(Number(month.slice(0, 4)));
  renderOwn();
}

function renderOwn() {
  const day = $('own').value;
  const info = day ? dayInfo(data, day) : null;
  if (!day) return $('own-result').replaceChildren();
  if (!info) return $('own-result').replaceChildren(el('p', { className: 'empty', textContent: '暫時只有 2027 同 2028 年嘅資料。' }));
  const clashes = avoid().includes(info.clash);
  const verdict = info.good
    ? el('span', { className: 'note good', textContent: '傳統曆法列為「宜嫁娶」' })
    : el('span', { className: 'note', textContent: '傳統曆法冇列為「宜嫁娶」。好多新人都會因為場地同親友時間揀呢啲日子，可以同家人傾吓。' });
  const box = card(info);
  box.lastChild.insertBefore(verdict, box.lastChild.children[2] ?? null);
  if (clashes) verdict.after(el('span', { className: 'note', textContent: `沖你揀咗要避開嘅生肖：${ANIMALS[info.clash]}` }));
  return $('own-result').replaceChildren(el('ul', { className: 'list' }, box));
}

function step(by) {
  $('month').selectedIndex += by;
  render();
}

try {
  const reply = await fetch('/lucky-date/almanac.json');
  if (!reply.ok) throw new Error(String(reply.status));
  data = await reply.json();
  const end = `${Number(data.from.slice(0, 4)) + Math.round(data.days.length / 365.25) - 1}-12`;
  for (let [y, m] = today.slice(0, 7).split('-').map(Number), key = today.slice(0, 7); key <= end;) {
    $('month').append(el('option', { value: key, textContent: `${y}年${m}月` }));
    m += 1;
    if (m > 12) { m = 1; y += 1; }
    key = `${y}-${String(m).padStart(2, '0')}`;
  }
  chips($('animals'), 'animal', ANIMALS.map((name, i) => [String(i), name]), { type: 'checkbox' });
  $('own').min = today;
  $('own').max = `${end}-31`;
  $('year').addEventListener('input', () => {
    const animal = animalOfYear(Number($('year').value));
    $('year-result').textContent = animal === null ? '' : `屬${ANIMALS[animal]}（1 月至 2 月初出世，可能屬上一年）`;
  });
  for (const id of ['month', 'rest', 'animals']) $(id).addEventListener('change', render);
  $('own').addEventListener('change', renderOwn);
  $('prev').addEventListener('click', () => step(-1));
  $('next').addEventListener('click', () => step(1));
  render();
} catch {
  $('none').hidden = false;
  $('none').textContent = '載入唔到日子資料，請重新整理頁面再試。';
}
