/** Ефекти шкали віх: гільзи, уламки цегли й іскри на canvas поверх шкали. */
type Kind = 'c' | 'x' | 's' | 'm';
interface P {
  x: number; y: number; vx: number; vy: number; g: number;
  l: number; L: number; r: number; vr: number; s: number;
  k: Kind; col?: string; b?: number; ph?: number;
}
export interface BarFx {
  setLive(on: boolean): void;
  burst(x: number, y: number): void;
  /** Іконка нагороди вилітає з танка по дузі у свою плашку; done викликається при «приземленні». */
  fly(src: string, from: HTMLElement, to: HTMLElement, done: () => void): void;
  /** Відколювання кута плашки: шматок відлітає, летять уламки, над плашкою курить дим. */
  chip(plate: HTMLElement): void;
  resize(): void;
  destroy(): void;
}

/**
 * Налаштування ефектів. Частоти — «на кадр при 60 к/с»: множ. на 60 дає штук за секунду
 * (від частоти монітора не залежать). 0 — вимкнути.
 */
export const FX = {
  casingRate: 0.12, // гільзи з прицілу: 0.12 ≈ 7 шт/с
  casingBounces: 2, // скільки разів гільза відскакує від дна шкали
  debrisRate: 1.6, // цегляна крихта з прицілу: 1.6 ≈ 100 шт/с
  burstDebris: 30, // уламків при влучанні в танк
  burstCasings: 10, // гільз при влучанні
  burstSparks: 20, // іскор при влучанні
  flyMs: 700, // політ іконки з танка в плашку
  smokeMs: 7000, // скільки курить дим над плашкою після відколу (Infinity — постійно)
  smokeRate: 0.09, // густота диму: 0.09 ≈ 5 клубів/с
};

const BRICK = ['#b5603a', '#8c4a31', '#6a3a28', '#a8573a'];
const R = (a: number, b: number) => a + Math.random() * (b - a);

export function createBarFx(canvas: HTMLCanvasElement, head: () => { x: number; y: number } | null): BarFx {
  const g = canvas.getContext('2d')!;
  let parts: P[] = [];
  let live = false;
  let raf = 0;
  let last = 0;
  let W = 0;
  let H = 0;
  let floor = 0;
  let alive = true;
  const host = canvas.parentElement;
  const overlays = new Set<Element>();
  const smokes: { pos: () => { x: number; y: number } | null; until: number }[] = [];
  const off = () => {
    const cl = document.documentElement.classList;
    return cl.contains('no-anim') || cl.contains('paused');
  };
  const resume = () => {
    if (live || smokes.length) kick();
  };
  window.addEventListener('ui-resume', resume);

  const add = (o: Partial<P> & { x: number; y: number; l: number; k: Kind }) =>
    parts.push({ vx: 0, vy: 0, g: 0, r: 0, vr: 0, s: 3, ...o, L: o.l } as P);
  const each = (rate: number, d: number, f: () => void) => {
    let k = rate * d;
    while (k > 0) {
      if (k >= 1 || Math.random() < k) f();
      k -= 1;
    }
  };
  const debris = (x: number, y: number, n: number, v: number) => {
    for (let i = 0; i < n; i += 1) {
      add({ x, y, vx: R(-v, v), vy: -R(1, v * 1.5), g: 0.25, r: R(0, 6), vr: R(-0.5, 0.5), s: R(2, 5), l: R(30, 60), k: 'x', col: BRICK[(Math.random() * 4) | 0] });
    }
  };
  const casing = (x: number, y: number, vx: number, vy: number) =>
    add({ x, y, vx, vy, g: 0.28, r: R(0, 6), vr: R(-0.4, 0.4), l: 70, k: 'c' });
  const dust = (x: number, y: number) => {
    for (let i = 0; i < 3; i += 1) {
      add({ x, y, vx: R(-0.8, 0.8), vy: -R(0.2, 1), g: 0.12, r: 0, vr: 0, s: R(1, 2), l: R(12, 24), k: 'x', col: '#8b7a68' });
    }
  };

  function resize() {
    const q = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    floor = H - 6;
    canvas.width = Math.max(1, W * q);
    canvas.height = Math.max(1, H * q);
    g.setTransform(q, 0, 0, q, 0, 0);
  }

  function emit(d: number) {
    const h = head();
    if (!h) return;
    each(FX.casingRate, d, () => casing(h.x - 6, h.y - 4, -R(0.6, 2), -R(2.5, 4.5)));
    each(FX.debrisRate, d, () =>
      add({ x: h.x, y: h.y + R(-3, 3), vx: R(-1.2, 3.2), vy: -R(1, 4), g: 0.25, r: R(0, 6), vr: R(-0.5, 0.5), s: R(1.5, 3.5), l: R(25, 50), k: 'x', col: BRICK[(Math.random() * 4) | 0] }),
    );
  }

  function emitSmoke(d: number) {
    const now = performance.now();
    for (let i = smokes.length - 1; i >= 0; i -= 1) {
      const s = smokes[i];
      if (s.until < now) {
        smokes.splice(i, 1);
        continue;
      }
      const at = s.pos();
      if (!at) continue;
      const fade = Math.min(1, (s.until - now) / 1800);
      each(FX.smokeRate * fade, d, () =>
        add({ x: at.x + R(-12, 12) + (Math.random() < 0.45 ? 10 : 0), y: at.y + R(-1, 3), vx: R(-0.1, 0.15), vy: -R(0.3, 0.65), s: R(3, 5), l: R(80, 120), k: 'm', ph: R(0, 6) }),
      );
    }
  }

  function draw(p: P) {
    const u = p.l / p.L;
    g.globalCompositeOperation = p.k === 's' ? 'lighter' : 'source-over';
    if (p.k === 'm') {
      const r = p.s * (1 + (1 - u) * 2.2);
      const q = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      q.addColorStop(0, `rgba(185,175,165,${0.22 * Math.min(1, u * 2.5) * Math.min(1, (1 - u) * 6)})`);
      q.addColorStop(1, 'rgba(185,175,165,0)');
      g.fillStyle = q;
      g.beginPath();
      g.arc(p.x, p.y, r, 0, 7);
      g.fill();
      return;
    }
    if (p.k === 's') {
      g.strokeStyle = `hsla(${30 + u * 25},100%,${55 + u * 30}%,${u})`;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x - p.vx * 2.2, p.y - p.vy * 2.2);
      g.stroke();
      return;
    }
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.r);
    if (p.k === 'c') {
      g.fillStyle = `rgba(226,178,72,${Math.min(1, u * 2)})`;
      g.fillRect(-1.6, -4.5, 3.2, 9);
    } else {
      g.globalAlpha = Math.min(1, u * 2);
      g.fillStyle = p.col ?? '#8c4a31';
      g.fillRect(-p.s, -p.s / 2, p.s * 2, p.s);
    }
    g.restore();
  }

  function tick(now: number) {
    const d = Math.min(0.05, (now - last) / 1000) * 60;
    last = now;
    g.clearRect(0, 0, W, H);
    if (off()) {
      // Пауза / no-anim: цикл зупиняємо повністю, поновить подія 'ui-resume'
      parts = [];
      raf = 0;
      return;
    } else {
      if (live) emit(d);
      emitSmoke(d);
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const p = parts[i];
        p.l -= d;
        if (p.l <= 0) {
          parts.splice(i, 1);
          continue;
        }
        p.vy += p.g * d;
        if (p.k === 'm') p.x += Math.sin(p.l * 0.07 + (p.ph ?? 0)) * 0.22 * d;
        p.x += p.vx * d;
        p.y += p.vy * d;
        p.r += p.vr * d;
        if (p.k === 'c' && p.y > floor) {
          p.y = floor;
          if ((p.b ?? 0) < FX.casingBounces) {
            p.vy = -Math.abs(p.vy) * 0.42;
            p.vx *= 0.7;
            p.b = (p.b ?? 0) + 1;
            dust(p.x, p.y);
          } else {
            p.vy = 0;
            p.vx *= 0.85;
          }
        }
        draw(p);
      }
    }
    raf = live || parts.length || smokes.length ? requestAnimationFrame(tick) : 0;
  }
  function kick() {
    if (raf || off()) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  resize();
  return {
    setLive(on) {
      live = on;
      if (on) kick();
    },
    burst(x, y) {
      if (off()) return;
      debris(x, y, FX.burstDebris, 4);
      for (let i = 0; i < FX.burstCasings; i += 1) casing(x, y, R(-2.5, 2.5), -R(2, 5));
      for (let i = 0; i < FX.burstSparks; i += 1) {
        const a = R(0, 6.3);
        const s = R(0.3, 1) * 5;
        add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1, g: 0.2, l: R(18, 38), k: 's' });
      }
      kick();
    },
    fly(src, from, to, done) {
      if (off() || !host || !src) {
        done();
        return;
      }
      const w = host.getBoundingClientRect();
      const a = from.getBoundingClientRect();
      const b = to.getBoundingClientRect();
      const x = a.left + a.width / 2 - w.left;
      const y = a.top + a.height / 2 - w.top;
      const dx = b.left + b.width / 2 - w.left - x;
      const dy = b.top + b.height / 2 - w.top - y;
      const img = document.createElement('img');
      img.src = src;
      img.alt = '';
      img.style.cssText = `position:absolute;left:${x - 16}px;top:${y - 16}px;width:32px;height:32px;z-index:6;pointer-events:none;object-fit:contain;filter:drop-shadow(0 0 8px rgba(255,200,90,.95))`;
      host.appendChild(img);
      overlays.add(img);
      img.animate(
        [
          { transform: 'translate(0,0) scale(.4) rotate(0)', opacity: 0 },
          { transform: `translate(${dx * 0.45}px,${dy - 34}px) scale(1.35) rotate(180deg)`, opacity: 1, offset: 0.5 },
          { transform: `translate(${dx}px,${dy}px) scale(1) rotate(360deg)`, opacity: 1 },
        ],
        { duration: FX.flyMs, easing: 'cubic-bezier(.3,.6,.4,1)' },
      ).onfinish = () => {
        img.remove();
        overlays.delete(img);
        if (alive) done();
      };
    },
    chip(plate) {
      if (off() || !host) return;
      const w = host.getBoundingClientRect();
      const c = canvas.getBoundingClientRect();
      const p = plate.getBoundingClientRect();
      const k = p.width / 40;
      // шматок плашки, що відлітає (форма збігається з clip-path у CSS)
      const shard = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      shard.setAttribute('viewBox', '0 0 40 40');
      shard.style.cssText = `position:absolute;left:${p.left - w.left}px;top:${p.top - w.top}px;width:${p.width}px;height:${p.height}px;z-index:6;overflow:visible;pointer-events:none;transform-origin:85% 10%`;
      shard.innerHTML = "<polygon points='22,0 40,0 40,18 37.2,11.4 32,9.4 29.4,3 25,4.6' fill='#0f2a26' stroke='#4ec9a3'/>";
      host.appendChild(shard);
      overlays.add(shard);
      shard.animate(
        [
          { transform: 'none', opacity: 1 },
          { transform: 'translate(16px,-30px) rotate(60deg)', opacity: 1, offset: 0.35 },
          { transform: 'translate(34px,34px) rotate(170deg)', opacity: 0 },
        ],
        { duration: 850, easing: 'cubic-bezier(.3,.1,.6,1)' },
      ).onfinish = () => {
        shard.remove();
        overlays.delete(shard);
      };
      const ox = p.left - c.left + 34 * k;
      const oy = p.top - c.top + 4 * k;
      for (let i = 0; i < 8; i += 1) {
        add({ x: ox, y: oy, vx: R(-1, 3.5), vy: -R(1, 3.5), g: 0.25, r: R(0, 6), vr: R(-0.5, 0.5), s: R(1, 2.6), l: R(25, 50), k: 'x', col: i % 2 ? '#3a8f78' : '#1b2f2b' });
      }
      for (let i = 0; i < 6; i += 1) {
        const a = R(-1.9, -0.2);
        const sp = R(2, 4.5);
        add({ x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 0.2, l: R(14, 26), k: 's' });
      }
      for (let i = 0; i < 4; i += 1) {
        add({ x: ox - 4 + R(-4, 6), y: oy + R(-4, 0), vx: R(0, 0.3), vy: -R(0.4, 0.8), s: R(4, 6), l: R(70, 100), k: 'm', ph: R(0, 6) });
      }
      smokes.push({
        pos: () => {
          const r = plate.getBoundingClientRect();
          const cc = canvas.getBoundingClientRect();
          return { x: r.left + r.width / 2 - cc.left, y: r.top - cc.top };
        },
        until: performance.now() + FX.smokeMs,
      });
      kick();
    },
    resize,
    destroy() {
      alive = false;
      window.removeEventListener('ui-resume', resume);
      overlays.forEach((e) => e.remove());
      overlays.clear();
      smokes.length = 0;
      live = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      parts = [];
    },
  };
}
