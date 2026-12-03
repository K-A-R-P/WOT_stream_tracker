/** 3D-нахил картки за курсором + блик, що йде за мишкою. Вимикається класом html.no-anim. */
export function tilt(node: HTMLElement) {
  let raf = 0;
  const off = () => document.documentElement.classList.contains('no-anim');

  function move(event: PointerEvent) {
    if (off()) return;
    const rect = node.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      node.style.setProperty('--tx', `${((0.5 - y) * 11).toFixed(2)}deg`);
      node.style.setProperty('--ty', `${((x - 0.5) * 14).toFixed(2)}deg`);
      node.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      node.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
      node.classList.add('tilting');
    });
  }

  function leave() {
    cancelAnimationFrame(raf);
    node.classList.remove('tilting');
    node.style.setProperty('--tx', '0deg');
    node.style.setProperty('--ty', '0deg');
  }

  node.addEventListener('pointermove', move);
  node.addEventListener('pointerleave', leave);
  return {
    destroy() {
      cancelAnimationFrame(raf);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerleave', leave);
    },
  };
}
