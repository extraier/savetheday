/**
 * 一般流程範本 — a starting point for a typical Hong Kong wedding day,
 * already split per role so the 負責人 filter works straight away. Every
 * row becomes an ordinary editable entry.
 */
import { computeMinutesBetween, nameOnlyAssignee } from './rundownPure';
import type { RundownDraft } from './rundownImport';

type Row = [start: string, end: string, group: string, title: string, roles: string, cue?: string];

const MORNING: Row[] = [
  ['06:00', '08:00', 'prep', '新娘化妝、梳頭', 'MUA'],
  ['07:30', '08:00', 'prep', '姊妹到女家集合、食早餐', '姊妹'],
  ['07:30', '08:00', 'prep', '兄弟到男家集合、食早餐', '兄弟'],
  ['08:00', '08:30', 'prep', '新娘換裙褂／婚紗', '姊妹'],
  ['08:00', '08:30', 'prep', '檢查花車、禮物、開門利是', '兄弟'],
  ['08:00', '08:45', 'prep', '拍攝新娘化妝及飾物', '攝影師'],
  ['08:30', '09:00', 'travel', '兄弟團陪新郎出發往女家', '兄弟'],
  ['08:30', '09:00', 'travel', '準備接新娘遊戲', '姊妹'],
  ['09:00', '09:45', 'travel', '接新娘、玩遊戲', '兄弟、姊妹'],
  ['09:45', '10:15', 'ceremony', '女家敬茶', '新人'],
  ['09:45', '10:15', 'ceremony', '幫手斟茶、收好利是首飾', '姊妹'],
  ['10:15', '10:30', 'ceremony', '女家影大合照', '攝影師'],
  ['10:30', '11:00', 'travel', '出門，車隊前往男家', '新人'],
  ['10:30', '11:00', 'travel', '撐傘、開車門、執行李', '兄弟、姊妹'],
  ['11:00', '11:30', 'ceremony', '男家敬茶', '新人'],
  ['11:00', '11:30', 'ceremony', '幫手斟茶、收好利是首飾', '姊妹'],
  ['11:30', '11:45', 'ceremony', '男家影大合照', '攝影師'],
  ['12:00', '13:30', 'prep', '午膳及休息', '新人'],
];

const EVENING: Row[] = [
  ['14:30', '16:00', 'prep', '場地佈置、檢查物資', '兄弟、姊妹'],
  ['14:30', '15:00', 'prep', '同酒店核對流程、菜單、枱數', '統籌'],
  ['15:00', '16:30', 'prep', '新娘補妝、換造型', 'MUA'],
  ['16:00', '16:30', 'reception', '音響、投影、咪高峰測試', '統籌'],
  ['16:30', '17:00', 'reception', '證婚儀式彩排', '新人'],
  ['16:30', '17:00', 'reception', '核對司儀稿', 'MC'],
  ['17:00', '17:30', 'reception', '接待處就位，準備簽到及禮金', '姊妹'],
  ['17:00', '17:30', 'reception', '帶位及安排證婚賓客入座', '兄弟'],
  ['17:30', '18:00', 'reception', '證婚儀式', '新人', '進場音樂'],
  ['17:30', '18:00', 'reception', '主持證婚儀式', 'MC'],
  ['17:30', '18:00', 'reception', '遞戒指、證婚文件及筆', '姊妹'],
  ['17:30', '18:00', 'reception', '拍攝證婚儀式', '攝影師'],
  ['18:00', '19:30', 'reception', '迎賓、同賓客影相', '新人', '背景音樂'],
  ['18:00', '19:30', 'reception', '接待處簽到、收禮金', '姊妹'],
  ['18:00', '19:30', 'reception', '迎賓帶位', '兄弟'],
  ['18:00', '19:30', 'reception', '供應迎賓飲品小食', '餐飲部同事'],
  ['19:30', '19:45', 'banquet', '宣佈開席，請賓客入座', 'MC'],
  ['19:45', '20:00', 'banquet', '新人進場', '新人', '第一次進場歌'],
  ['19:45', '20:00', 'banquet', '控制燈光、門口 cue 位', '餐飲部同事'],
  ['20:00', '20:15', 'banquet', '切蛋糕、祝酒', '新人', '切蛋糕音樂'],
  ['20:00', '20:15', 'banquet', '準備蛋糕刀、香檳', '餐飲部同事'],
  ['20:15', '20:30', 'banquet', '第一道菜上菜', '餐飲部同事', '上菜音樂'],
  ['20:15', '20:45', 'banquet', '播放成長片段', '統籌', '成長片段'],
  ['20:30', '21:00', 'banquet', '新娘換晚裝', 'MUA'],
  ['21:00', '21:15', 'banquet', '二次進場', '新人', '二次進場歌'],
  ['21:00', '21:15', 'banquet', '介紹二次進場', 'MC'],
  ['21:15', '21:30', 'banquet', '新人致詞', '新人'],
  ['21:30', '22:15', 'banquet', '逐枱敬酒', '新人', '背景音樂'],
  ['21:30', '22:15', 'banquet', '陪同敬酒、斟酒、收利是', '兄弟、姊妹'],
  ['21:30', '22:15', 'banquet', '跟拍敬酒', '攝影師'],
  ['22:15', '22:30', 'banquet', '甜品及美點上枱', '餐飲部同事'],
  ['22:30', '23:00', 'after', '送客、同賓客影相', '新人'],
  ['22:30', '23:00', 'after', '派回禮禮物', '姊妹'],
  ['23:00', '23:30', 'after', '執拾物資、點算禮金', '兄弟、姊妹'],
  ['23:00', '23:30', 'after', '同酒店埋單', '統籌'],
];

export const TEMPLATE_SECTIONS = [
  { id: 'morning', label: '朝早：接新娘、敬茶', count: MORNING.length },
  { id: 'evening', label: '晚宴：證婚、進場、敬酒、送客', count: EVENING.length },
] as const;

export function buildTemplate(sections: string[]): RundownDraft[] {
  const rows = [
    ...(sections.includes('morning') ? MORNING : []),
    ...(sections.includes('evening') ? EVENING : []),
  ];
  return rows.map(([startTime, end, group, title, roles, cue]) => ({
    startTime,
    durationMin: computeMinutesBetween(startTime, end),
    title,
    group,
    location: '',
    notes: '',
    cue: cue || '',
    assignedHelpers: roles.split('、').map(nameOnlyAssignee),
  }));
}
