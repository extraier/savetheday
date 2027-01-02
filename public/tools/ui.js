// Small helpers shared by the three pages. Text always goes in as text, never as HTML.
export const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...kids.filter((kid) => kid !== null && kid !== undefined && kid !== false));
  return node;
}

let timer;
export function toast(text) {
  const box = $('toast');
  box.textContent = text;
  box.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { box.hidden = true; }, 2000);
}

export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('複製咗');
  } catch {
    // Some in-app browsers (Instagram) refuse the clipboard: use a hidden text box.
    const area = el('textarea', { value: text, readOnly: true });
    area.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.append(area);
    area.select();
    const done = document.execCommand('copy');
    area.remove();
    toast(done ? '複製咗' : '複製唔到，請長按文字複製');
  }
}

export const copyButton = (text, label = '複製') =>
  el('button', { type: 'button', className: 'ghost', textContent: label, onclick: () => copy(text) });

export function chips(box, name, options, { type = 'radio', checked = '' } = {}) {
  box.replaceChildren(...options.map(([value, label]) => el('label', { className: 'chip' },
    el('input', { type, name, value, checked: value === checked }), el('span', { textContent: label }))));
}
