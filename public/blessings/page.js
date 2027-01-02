import { $, chips, copy, copyButton, el } from '/tools/ui.js';
import { SCENES, search } from '/blessings/data.js';

let shown = [];

function render() {
  const scene = document.querySelector('[name=scene]:checked').value;
  shown = search(scene, $('find').value);
  $('tip').textContent = SCENES.find(([id]) => id === scene)?.[2] ?? `全部 ${shown.length} 句`;
  $('list').replaceChildren(...shown.map((row) => el('li', { className: 'item saying' },
    el('div', {}, el('p', { textContent: row.line }), scene === 'all' ? el('p', { className: 'meta', textContent: row.scene }) : null),
    copyButton(row.line))));
  $('none').hidden = shown.length > 0;
  $('copy-all').disabled = shown.length === 0;
}

chips($('scenes'), 'scene', [['all', '全部'], ...SCENES], { checked: 'tea-parents' });
$('scenes').addEventListener('change', render);
$('find').addEventListener('input', () => {
  // Searching looks through every occasion.
  if ($('find').value.trim()) document.querySelector('[name=scene][value=all]').checked = true;
  render();
});
$('copy-all').addEventListener('click', () => copy(`${shown.map((row) => row.line).join('\n')}\n\nsavetheday.io/blessings`));
render();
