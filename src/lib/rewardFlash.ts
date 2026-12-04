/** Одноразовий спалах картки, коли нагорода щойно стала доступною. */
import { SPARKS } from './sparks';

interface Params {
  id: number;
  unlocked: boolean;
}

const fired = new Set<number>();

export function rewardFlash(node: HTMLElement, params: Params) {
  let current = params;
  let timer: number | undefined;
  let burst: HTMLDivElement | null = null;

  function fire() {
    if (fired.has(current.id)) return;
    fired.add(current.id);

    node.classList.add('just-unlocked');
    const rect = node.getBoundingClientRect();
    burst = document.createElement('div');
    burst.className = 'reward-burst';
    burst.style.left = `${rect.left + rect.width / 2}px`;
    burst.style.top = `${rect.top + rect.height / 2}px`;
    burst.innerHTML = SPARKS.map(
      (spark) =>
        `<i style="--dx:${spark.dx}px;--dy:${spark.dy}px;--dl:${spark.delay}ms;--sz:${spark.size}px"></i>`,
    ).join('');
    document.body.appendChild(burst);

    timer = window.setTimeout(() => {
      node.classList.remove('just-unlocked');
      burst?.remove();
      burst = null;
      fired.delete(current.id);
      timer = undefined;
    }, 1300);
  }

  return {
    update(next: Params) {
      if (!current.unlocked && next.unlocked) fire();
      current = next;
    },
    destroy() {
      if (timer !== undefined) window.clearTimeout(timer);
      node.classList.remove('just-unlocked');
      burst?.remove();
    },
  };
}
