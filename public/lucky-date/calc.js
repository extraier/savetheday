// Date maths for /lucky-date. Days are 'YYYY-MM-DD' strings; almanac.json has one row per day:
// [lunar month (negative = leap), lunar day, stem-branch, 1 = 宜嫁娶 and not 忌嫁娶, 1 = clashes with the year (歲破)]
export const ANIMALS = ['鼠', '牛', '虎', '兔', '龍', '蛇', '馬', '羊', '猴', '雞', '狗', '豬'];
const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
const MONTHS = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
const DIGITS = '一二三四五六七八九十';
const WEEK = '日一二三四五六';
const DAY = 864e5;

const utc = (iso) => Date.parse(`${iso}T00:00:00Z`);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

export const hkToday = (now = Date.now()) => iso(now + 8 * 36e5);
export const addDays = (day, n) => iso(utc(day) + n * DAY);

export function lunarText(month, day) {
  const d = day <= 10 ? `初${DIGITS[day - 1]}` : day < 20 ? `十${DIGITS[day - 11]}` : day === 20 ? '二十' : day < 30 ? `廿${DIGITS[day - 21]}` : '三十';
  return `農曆${month < 0 ? '閏' : ''}${MONTHS[Math.abs(month) - 1]}月${d}`;
}

export function animalOfYear(year) {
  return Number.isInteger(year) && year >= 1900 && year <= 2100 ? (year - 4) % 12 : null;
}

export function dayInfo(data, day) {
  const row = data.days[Math.round((utc(day) - utc(data.from)) / DAY)];
  if (!row) return null;
  const [month, date, stemBranch, good, yearClash] = row;
  const weekday = new Date(utc(day)).getUTCDay();
  const notes = [];
  if (yearClash) notes.push('當日同年份相沖（歲破），有啲師傅會避開');
  if ([3, 7, 13, 18, 22, 27].includes(date)) notes.push('民間所講嘅「三娘煞」日，有啲家庭會避開');
  if (Math.abs(month) === 7) notes.push('農曆七月，法律上冇限制，但有啲長輩會介意');
  return {
    day, weekday, weekText: `星期${WEEK[weekday]}`, lunar: lunarText(month, date), stemBranch,
    clash: (BRANCHES.indexOf(stemBranch[1]) + 6) % 12, good: good === 1, notes,
    holiday: data.holidays[day] ?? null,
  };
}

export function goodDays(data, month, { avoid = [], restOnly = false, from = '' } = {}) {
  const found = [];
  for (let day = `${month}-01`; day.startsWith(month); day = addDays(day, 1)) {
    const info = dayInfo(data, day);
    if (!info?.good || day < from || avoid.includes(info.clash)) continue;
    if (restOnly && info.weekday !== 0 && info.weekday !== 6 && !info.holiday) continue;
    found.push(info);
  }
  return found;
}

// Notice of intended marriage: no more than 3 months before the wedding, and 15 clear days
// must pass between giving notice and the wedding.
export function noticeWindow(day) {
  const [y, m, d] = day.split('-').map(Number);
  const same = new Date(Date.UTC(y, m - 4, d));
  // 31 May minus 3 months has no 31 Feb, so Date rolls forward to 3 March: a safe (later) start.
  return { first: iso(+same), last: addDays(day, -16) };
}
