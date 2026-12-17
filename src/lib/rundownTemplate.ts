/**
 * 一般流程範本 — a starting point for a typical Hong Kong wedding day with
 * an evening banquet. Every row becomes an ordinary editable entry.
 *
 * v2 (Dec 2026): timing and steps follow Roger's 一般晚宴流程參考 sheet,
 * with one couple's own details left out. A row can hold several people,
 * each with their own task, so the 負責人 filter shows everyone's part.
 */
import { computeMinutesBetween, nameOnlyAssignee, type Assignee } from './rundownPure';
import type { RundownDraft } from './rundownImport';

type Row = {
  at: [start: string, end: string];
  group: string;
  title: string;
  who: [role: string, task?: string][];
  place?: string;
  cue?: string;
  notes?: string;
};

const MORNING: Row[] = [
  { at: ['05:00', '06:15'], group: 'prep', title: '新娘梳洗、更衣', who: [['新娘']], place: '女家' },
  { at: ['05:45', '06:45'], group: 'prep', title: '新郎梳洗、更衣', who: [['新郎']], place: '男家' },
  { at: ['06:15', '08:00'], group: 'prep', title: '新娘及家人化妝', who: [['新娘'], ['MUA']], place: '女家' },
  { at: ['06:15', '07:30'], group: 'prep', title: '姊妹到達，準備早餐', who: [['姊妹']], place: '女家' },
  { at: ['06:45', '07:00'], group: 'prep', title: '點齊所需物品', who: [['新郎']], place: '男家', notes: '個人物品：電話、銀包、身份證、鎖匙\n婚禮物品：禮服、配飾、戒指、利是、花球\n各項尾數費用及收據' },
  { at: ['07:00', '07:30'], group: 'prep', title: '兄弟集合、食早餐', who: [['兄弟']], place: '男家' },
  { at: ['07:30', '08:15'], group: 'prep', title: '預備遊戲及敬茶物品', who: [['姊妹']], place: '女家', notes: '茶具、紅棗蓮子茶、開門遊戲道具' },
  { at: ['07:30', '08:30'], group: 'travel', title: '兄弟團陪新郎出發到女家', who: [['新郎'], ['兄弟', '聯絡花車，確認到達時間']], place: '男家' },
  { at: ['08:30', '09:15'], group: 'prep', title: '拍攝新娘、姊妹及家人花絮', who: [['新娘'], ['姊妹', '提點家人換好衣服'], ['攝影師']], place: '女家' },
  { at: ['08:30', '09:15'], group: 'travel', title: '到達女家，準備迎接', who: [['新郎', '化妝後在樓下等候'], ['兄弟', '佈置花車，聯絡旅遊巴確認時間']], place: '女家' },
  { at: ['09:15', '09:30'], group: 'travel', title: '迎接新郎及兄弟團', who: [['新郎', '帶備花球'], ['兄弟'], ['姊妹', '同兄弟互相聯絡']], place: '女家' },
  { at: ['09:30', '10:15'], group: 'travel', title: '接新娘、玩遊戲', who: [['新郎'], ['兄弟', '準備開門利是'], ['姊妹', '主持遊戲'], ['攝影師']], place: '女家' },
  { at: ['10:15', '10:45'], group: 'ceremony', title: '女家敬茶及合照', who: [['新人'], ['姊妹', '遞茶、講吉利說話，保管金器及利是'], ['攝影師']], place: '女家' },
  { at: ['10:45', '11:00'], group: 'travel', title: '點算及搬運物資', who: [['兄弟'], ['姊妹']], place: '女家' },
  { at: ['11:00', '11:30'], group: 'travel', title: '出門', who: [['新人'], ['兄弟', '通知家人出發'], ['姊妹', '撐紅傘、灑米']], place: '女家' },
  { at: ['12:00', '12:30'], group: 'ceremony', title: '男家敬茶及合照', who: [['新人'], ['姊妹', '遞茶，保管金器及利是'], ['攝影師']], place: '男家' },
  { at: ['12:30', '13:30'], group: 'prep', title: '午膳', who: [['新人']], place: '男家' },
  { at: ['13:30', '14:30'], group: 'prep', title: '新娘換婚紗及轉妝', who: [['新娘'], ['MUA']], place: '男家' },
  { at: ['13:30', '14:00'], group: 'travel', title: '點算物資，準備出發', who: [['兄弟'], ['姊妹']], place: '男家' },
  { at: ['14:30', '16:00'], group: 'travel', title: '外影，然後前往婚宴場地', who: [['新人'], ['攝影師']] },
];

const EVENING: Row[] = [
  { at: ['16:00', '16:30'], group: 'prep', title: '到達婚宴場地，安頓物資', who: [['兄弟', '放好新人物品，試播音樂及片段'], ['姊妹', '放好新人物品，佈置接待處及相簿區'], ['餐飲部同事', '佈置證婚場地']] },
  { at: ['16:00', '16:30'], group: 'prep', title: '場地交場', who: [['統籌', '同經理核對場地佈置、菜單及枱數']] },
  { at: ['16:30', '16:45'], group: 'reception', title: '全體工作人員 Briefing', who: [['統籌', '講解流程、崗位及入席安排'], ['MC'], ['兄弟'], ['姊妹', '收集證婚用身份證及戒指'], ['餐飲部同事']], cue: '席前背景音樂、婚紗相片段' },
  { at: ['16:45', '17:00'], group: 'reception', title: '進場及企位綵排', who: [['新人'], ['兄弟'], ['姊妹'], ['MC']] },
  { at: ['17:00', '17:30'], group: 'prep', title: '新娘換婚紗、新郎換禮服', who: [['新娘'], ['新郎'], ['MUA']] },
  { at: ['17:00', '17:30'], group: 'prep', title: '主人家更衣、佩戴襟花', who: [['父母'], ['統籌', '協助佩戴襟花']] },
  { at: ['17:00', '17:30'], group: 'reception', title: '接待處開始運作', who: [['兄弟', '接待賓客、代收人情'], ['姊妹', '安排簽名、提供枱號']] },
  { at: ['17:00', '17:30'], group: 'reception', title: '預備證婚儀式', who: [['MC', '同律師核對證婚稿及安排'], ['餐飲部同事', '預備蛋糕、刀、碟及香檳']] },
  { at: ['17:30', '18:00'], group: 'reception', title: '證婚儀式', who: [['新人'], ['MC', '請賓客關上響鬧裝置，邀請新人及主婚人'], ['兄弟', '保管結婚證書及證件'], ['姊妹', '遞戒指'], ['餐飲部同事', '關上場地大門'], ['攝影師']], cue: '進場音樂、證婚音樂' },
  { at: ['18:00', '18:15'], group: 'reception', title: '切蛋糕、拋花球、大合照', who: [['新人'], ['MC', '帶領環節'], ['兄弟'], ['姊妹'], ['餐飲部同事', '推出蛋糕'], ['攝影師']], cue: '切蛋糕音樂' },
  { at: ['18:15', '19:30'], group: 'reception', title: '迎賓及合照', who: [['新人', '新娘可先換迎賓晚裝'], ['MC', '邀請賓客享用小食及飲品'], ['兄弟', '招待及帶位'], ['姊妹', '接待處簽到'], ['餐飲部同事', '還原晚宴佈置，供應小食及飲品'], ['攝影師']], cue: '背景音樂' },
  { at: ['19:30', '19:50'], group: 'ceremony', title: '長輩敬茶', who: [['新人'], ['兄弟', '記錄收到的利是及禮物'], ['姊妹', '遞茶'], ['餐飲部同事', '預備茶具']], notes: '長輩到場後可隨時安排' },
  { at: ['19:50', '20:00'], group: 'banquet', title: '開始呼籲入席', who: [['MC'], ['統籌', '同經理確認開席圍數']] },
  { at: ['19:50', '20:20'], group: 'prep', title: '新娘換婚紗、補妝', who: [['新娘'], ['MUA'], ['姊妹', '協助換衫，點算金器']] },
  { at: ['20:00', '20:20'], group: 'banquet', title: '最後呼籲入席', who: [['MC', '提示晚宴即將開始'], ['統籌', '預備成長片段'], ['兄弟', '收拾接待處，將利是及禮物放入新娘房']] },
  { at: ['20:20', '20:30'], group: 'banquet', title: '晚宴開始、播放成長片段', who: [['MC', '介紹新人及片段'], ['統籌', '播放片段'], ['新人', '在正門準備'], ['兄弟', '預備花瓣'], ['姊妹', '預備花瓣']], cue: '司儀上台音樂、成長片段' },
  { at: ['20:30', '20:40'], group: 'banquet', title: '新人進場', who: [['MC', '邀請新人進場'], ['新人'], ['兄弟', '拋花瓣'], ['姊妹', '拋花瓣'], ['攝影師']], cue: '進場音樂' },
  { at: ['20:40', '20:50'], group: 'banquet', title: '交杯、切蛋糕、祝酒致辭', who: [['MC', '帶領台上儀式'], ['新人'], ['餐飲部同事', '送上香檳及蛋糕'], ['攝影師']], cue: '祝酒音樂' },
  { at: ['20:50', '21:00'], group: 'banquet', title: '起菜：第 1 道菜（乳豬）', who: [['MC', '宣佈晚宴開始'], ['新人'], ['餐飲部同事', '上菜']], cue: '乳豬音樂' },
  { at: ['21:00', '21:20'], group: 'banquet', title: '第 2 至 3 道菜', who: [['餐飲部同事', '上菜']], cue: '背景音樂' },
  { at: ['21:00', '21:30'], group: 'prep', title: '新娘換敬酒晚裝', who: [['新娘'], ['MUA'], ['姊妹', '協助換衫及佩戴金器']] },
  { at: ['21:20', '21:30'], group: 'banquet', title: '第 4 道菜、播放接新娘片段', who: [['MC', '介紹片段'], ['統籌', '主家席分好餸菜後播放'], ['餐飲部同事', '上菜']], cue: '接新娘片段' },
  { at: ['21:30', '21:40'], group: 'banquet', title: '第 5 道菜', who: [['餐飲部同事', '上菜']] },
  { at: ['21:40', '22:10'], group: 'banquet', title: '逐枱敬酒', who: [['新人'], ['MC'], ['兄弟', '陪同敬酒'], ['姊妹', '陪同敬酒'], ['餐飲部同事', '暫停上菜'], ['攝影師']], cue: '敬酒音樂' },
  { at: ['22:10', '22:20'], group: 'banquet', title: '第 6 至 7 道菜', who: [['餐飲部同事', '上菜']], cue: '背景音樂' },
  { at: ['22:10', '22:20'], group: 'prep', title: '新娘換送客晚裝', who: [['新娘'], ['MUA'], ['姊妹', '協助換衫，點算金器']] },
  { at: ['22:20', '22:40'], group: 'banquet', title: '第 8 至 10 道菜及甜品', who: [['餐飲部同事', '上菜']] },
  { at: ['22:20', '22:40'], group: 'banquet', title: '同賓客補影合照', who: [['MC', '邀請賓客補影'], ['新人'], ['兄弟', '協助安排次序'], ['攝影師']] },
  { at: ['22:40', '23:00'], group: 'after', title: '送客', who: [['新人'], ['姊妹', '派回禮'], ['攝影師']], cue: '送客音樂' },
  { at: ['22:40', '23:00'], group: 'after', title: '收拾物資', who: [['兄弟', '點算物資及收好人情']] },
  { at: ['23:00', '23:30'], group: 'after', title: '找尾數', who: [['新人'], ['統籌', '同酒店核對帳單']] },
];

export const TEMPLATE_SECTIONS = [
  { id: 'morning', label: '朝早：梳洗、接新娘、敬茶、外影', count: MORNING.length },
  { id: 'evening', label: '晚宴：證婚、進場、敬酒、送客', count: EVENING.length },
] as const;

/** `resolve` can turn a role such as 新郎 into the couple's own record. */
export function buildTemplate(
  sections: string[],
  resolve: (name: string) => Assignee = nameOnlyAssignee,
): RundownDraft[] {
  const rows = [
    ...(sections.includes('morning') ? MORNING : []),
    ...(sections.includes('evening') ? EVENING : []),
  ];
  return rows.map((r) => ({
    startTime: r.at[0],
    durationMin: computeMinutesBetween(r.at[0], r.at[1]),
    title: r.title,
    group: r.group,
    location: r.place || '',
    notes: r.notes || '',
    cue: r.cue || '',
    assignedHelpers: r.who.map(([name, task]) => ({
      ...resolve(name),
      ...(task ? { task } : {}),
    })),
  }));
}
