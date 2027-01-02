import { $, chips, copyButton, el } from '/tools/ui.js';
import { GAMES, LEVELS, PLACES, draw, filterGames } from '/groom-games/data.js';

const picked = (name) => document.querySelector(`[name=${name}]:checked`).value;
const choice = () => filterGames({ place: picked('place'), level: Number(picked('level')), men: Number($('men').value) });
let plan = [];

function card(game, open) {
  return el('li', { className: 'item' },
    el('h3', { textContent: game.name }),
    el('p', { className: 'meta', textContent: `約 ${game.minutes} 分鐘，${LEVELS[game.level]}，新郎加兄弟 ${game.men} 人起` }),
    el('p', { className: 'meta', textContent: `地點：${game.where.map((w) => PLACES[w]).join('、')}` }),
    el('details', { open },
      el('summary', { textContent: '點玩' }),
      el('ol', {}, ...game.steps.map((step) => el('li', { textContent: step }))),
      el('p', { className: 'meta', textContent: `要準備：${game.props.join('、') || '唔使準備'}` }),
      game.care ? el('span', { className: 'note', textContent: game.care }) : null));
}

function renderPlan() {
  if (!plan.length) return $('plan').replaceChildren();
  const minutes = plan.reduce((sum, game) => sum + game.minutes, 0);
  const props = [...new Set(plan.flatMap((game) => game.props))];
  const text = [`玩新郎流程（約 ${minutes} 分鐘）`, ...plan.map((game, i) => `\n${i + 1}. ${game.name}（${game.minutes} 分鐘）\n${game.steps.map((s) => `・${s}`).join('\n')}${game.care ? `\n注意：${game.care}` : ''}`), `\n要準備：${props.join('、') || '唔使準備'}`, '\nsavetheday.io/groom-games'].join('\n');
  return $('plan').replaceChildren(
    el('p', { textContent: `抽到 ${plan.length} 個遊戲，約 ${minutes} 分鐘` }),
    el('ul', { className: 'list' }, ...plan.map((game) => card(game, false))),
    el('p', {}, el('strong', { textContent: '要準備：' }), props.join('、') || '唔使準備'),
    el('p', {}, copyButton(text, '複製成個流程')));
}

function render() {
  const games = choice();
  $('count').textContent = games.length ? `${games.length} 個遊戲（全部共 ${GAMES.length} 個）` : '';
  $('list').replaceChildren(...games.map((game) => card(game, false)));
  $('none').hidden = games.length > 0;
  $('draw').disabled = games.length === 0;
  plan = [];
  renderPlan();
}

chips($('place'), 'place', [['all', '全部'], ...Object.entries(PLACES)], { checked: 'all' });
chips($('level'), 'level', [['3', '全部'], ['1', '淨係斯文'], ['2', '斯文加搞笑']], { checked: '3' });
for (const id of ['place', 'level', 'men']) $(id).addEventListener('change', render);
$('draw').addEventListener('click', () => {
  plan = draw(choice(), Number($('how-many').value));
  $('draw').textContent = '再抽過';
  renderPlan();
});
render();
