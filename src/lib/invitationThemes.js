// Guest invitation themes. 'plain' keeps the original single-page
// layout; the others use the cover + tabs layout. Colours are written
// out so contrast can be checked; serif stacks use each phone's own
// Chinese serif, so nothing extra downloads on venue Wi-Fi.

const SERIF = "'Noto Serif TC', 'Noto Serif CJK TC', 'Songti TC', 'PMingLiU', serif";
const SANS = "system-ui, -apple-system, 'PingFang HK', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif";

export const INVITATION_THEMES = {
  hongbao: {
    id: 'hongbao',
    label: '囍紅',
    description: '深紅配金，傳統喜慶',
    cover: { bg: '#7a1420', ink: '#fbecd0', accent: '#e6be74', muted: '#f0d2b0' },
    page: { bg: '#fbf5ec', card: '#ffffff', ink: '#3b1a14', muted: '#7a5a4f', line: '#ecdccb' },
    action: { bg: '#8f1b28', ink: '#ffffff' },
    display: SERIF,
    body: SANS,
  },
  ivory: {
    id: 'ivory',
    label: '象牙白',
    description: '米白配墨黑，簡約',
    cover: { bg: '#f4efe6', ink: '#1f1d1a', accent: '#9a7b4f', muted: '#5f584e' },
    page: { bg: '#faf8f3', card: '#ffffff', ink: '#1f1d1a', muted: '#5f584e', line: '#e7e1d6' },
    action: { bg: '#1f1d1a', ink: '#faf8f3' },
    display: SERIF,
    body: SANS,
  },
  garden: {
    id: 'garden',
    label: '園林綠',
    description: '鼠尾草綠，戶外花園',
    cover: { bg: '#2f4a3a', ink: '#f3efe2', accent: '#cdb98a', muted: '#d5dccd' },
    page: { bg: '#f4f5ef', card: '#ffffff', ink: '#1f2d24', muted: '#566357', line: '#dfe3d6' },
    action: { bg: '#2f4a3a', ink: '#f3efe2' },
    display: SERIF,
    body: SANS,
  },
};

/** The theme for a template id, or null for the original layout. */
export function invitationTheme(templateId) {
  return INVITATION_THEMES[templateId] || null;
}
