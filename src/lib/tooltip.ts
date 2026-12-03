/** Спільний темний тултип із золотою рамкою замість нативного title. */
let tip: HTMLDivElement | null = null;
let owner: HTMLElement | null = null;

function ensureTip(): HTMLDivElement {
  if (tip) return tip;
  tip = document.createElement('div');
  tip.className = 'wt-tip';
  tip.setAttribute('role', 'tooltip');
  document.body.appendChild(tip);
  return tip;
}

function place(x: number, y: number) {
  if (!tip) return;
  const w = tip.offsetWidth;
  const h = tip.offsetHeight;
  const left = Math.max(8, Math.min(x + 14, window.innerWidth - w - 8));
  const top = y + h + 16 > window.innerHeight ? Math.max(8, y - h - 14) : y + 16;
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}

function placeAt(node: HTMLElement) {
  const rect = node.getBoundingClientRect();
  place(rect.left, rect.bottom);
}

function show(text: string, node: HTMLElement, pointer?: { clientX: number; clientY: number }) {
  if (!text) return;
  const el = ensureTip();
  el.textContent = text;
  el.classList.add('on');
  owner = node;
  if (pointer) place(pointer.clientX, pointer.clientY);
  else placeAt(node);
}

function hide() {
  tip?.classList.remove('on');
  owner = null;
}

window.addEventListener('scroll', hide, true);
window.addEventListener('resize', hide);

export function tooltip(node: HTMLElement, text: string) {
  let value = text;

  if (value) node.setAttribute('aria-label', value);

  const enter = (event: MouseEvent) => show(value, node, event);
  const move = (event: MouseEvent) => {
    if (owner === node) place(event.clientX, event.clientY);
  };
  const leave = () => {
    if (owner === node) hide();
  };
  const focus = () => show(value, node);
  const blur = () => {
    if (owner === node) hide();
  };

  node.addEventListener('mouseenter', enter);
  node.addEventListener('mousemove', move);
  node.addEventListener('mouseleave', leave);
  node.addEventListener('focus', focus);
  node.addEventListener('blur', blur);

  return {
    update(next: string) {
      value = next;
      if (value) node.setAttribute('aria-label', value);
      else node.removeAttribute('aria-label');
      if (owner === node && tip) tip.textContent = value;
    },
    destroy() {
      node.removeEventListener('mouseenter', enter);
      node.removeEventListener('mousemove', move);
      node.removeEventListener('mouseleave', leave);
      node.removeEventListener('focus', focus);
      node.removeEventListener('blur', blur);
      if (owner === node) hide();
      node.removeAttribute('aria-label');
    },
  };
}
