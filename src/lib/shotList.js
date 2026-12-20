import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';

/**
 * Common shots to start from. Our own wording; the couple adds,
 * removes and renames freely.
 */
export const SHOT_TEMPLATE = [
  '新娘化妝、婚紗細節',
  '戒指、婚鞋、花球特寫',
  '新郎扣襟花',
  '兄弟玩門遊戲',
  '新郎接到新娘一刻',
  '男家敬茶（每位長輩）',
  '女家敬茶（每位長輩）',
  '證婚簽紙',
  '交換戒指',
  '新人入場',
  '切蛋糕',
  '祝酒',
  '新人致辭',
  '雙方家人合照',
  '兄弟姊妹合照',
  '全體賓客大合照',
];

export const newShotId = () =>
  `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const templateShots = () =>
  SHOT_TEMPLATE.map((title, i) => ({ id: `t${i}${newShotId()}`.slice(0, 40), title, note: '', rundownId: '' }));

/** Address the photographer opens; always the public site. */
export function shotListUrl(token, origin = 'https://savetheday.io') {
  return token ? `${origin}/?shot-list=${encodeURIComponent(token)}` : '';
}

const call = async (name, data) => (await httpsCallable(functions, name)(data)).data || {};

/** who: { ownerUid, eventId } for the couple, or { token } for a share link. */
export async function getShotList(who) {
  const d = await call('shotListGet', who);
  return {
    title: d.title || '',
    shots: Array.isArray(d.shots) ? d.shots : [],
    slots: Array.isArray(d.slots) ? d.slots : [],
    canEdit: d.canEdit === true,
    linkToken: d.linkToken || null,
  };
}

export async function saveShotList({ ownerUid, eventId, shots }) {
  const d = await call('shotListSave', { ownerUid, eventId, shots });
  return Array.isArray(d.shots) ? d.shots : [];
}

export async function tickShot(who, id, done) {
  const d = await call('shotListTick', { ...who, id, done });
  return Array.isArray(d.shots) ? d.shots : [];
}

export async function setShotListLink({ ownerUid, eventId, action }) {
  const d = await call('shotListLink', { ownerUid, eventId, action });
  return d.token || null;
}

/** Slot label like 「10:30 敬茶」 for a rundown entry id. */
export function slotLabel(slotsById, rundownId) {
  const s = rundownId && slotsById[rundownId];
  return s ? [s.startTime, s.title].filter(Boolean).join(' ') : '';
}
