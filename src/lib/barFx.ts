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
  combo(x: number, y: number): void;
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
  smokeMs: 2600, // димок над нагородою (короткий, щоб не їсти процесор у треї)
  smokeRate: 0.1, // ≈ 6 частинок/с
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
  let paused = document.hidden;
  const off = () =>
    paused ||
    document.documentElement.classList.contains('tray-hidden') ||
    document.documentElement.classList.contains('no-anim');

  // Готовий спрайт диму — не створюємо градієнт кожен кадр.
  const smokeSprite = document.createElement('canvas');
  smokeSprite.width = 32;
  smokeSprite.height = 32;
  const sg = smokeSprite.getContext('2d')!;
  const smokeGrad = sg.createRadialGradient(16, 16, 0, 16, 16, 16);
  smokeGrad.addColorStop(0, 'rgba(205,198,188,.5)');
  smokeGrad.addColorStop(1, 'rgba(185,175,165,0)');
  sg.fillStyle = smokeGrad;
  sg.fillRect(0, 0, 32, 32);
  let smoke: { x: number; y: number; until: number } | null = null;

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

  function sparks(x: number, y: number) {
    for (let i = 0; i < FX.burstSparks; i += 1) {
      const a = R(0, 6.3);
      const s = R(0.3, 1) * 5;
      add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1, g: 0.2, l: R(18, 38), k: 's' });
    }
  }

  function draw(p: P) {
    const u = p.l / p.L;
    g.globalCompositeOperation = p.k === 's' ? 'lighter' : 'source-over';
    if (p.k === 'm') {
      const size = p.s * (1 + (1 - u) * 2.2);
      g.globalAlpha = Math.min(1, u * 2) * Math.min(1, (1 - u) * 5) * 0.8;
      g.drawImage(smokeSprite, p.x - size / 2, p.y - size / 2, size, size);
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
      parts = [];
    } else {
      if (live) emit(d);
      if (smoke) {
        if (now < smoke.until) {
          const fade = Math.min(1, (smoke.until - now) / 1200);
          each(FX.smokeRate * fade, d, () =>
            add({
              x: smoke!.x + R(-10, 10), y: smoke!.y + R(-1, 3),
              vx: R(-0.1, 0.15), vy: -R(0.3, 0.65), g: 0, r: 0, vr: 0,
              s: R(3, 5), l: R(60, 100), k: 'm', ph: R(0, 6),
            }),
          );
        } else {
          smoke = null;
        }
      }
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
    raf = !paused && (live || parts.length) ? requestAnimationFrame(tick) : 0;
  }
  function kick() {
    if (raf || off()) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  const onVisibility = () => {
    paused = document.hidden;
    if (paused) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      parts = [];
      smoke = null;
      g.clearRect(0, 0, W, H);
    } else {
      kick();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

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
      sparks(x, y);
      kick();
    },
    combo(x, y) {
      if (off()) return;
      debris(x, y, FX.burstDebris, 4);
      sparks(x, y);
      smoke = { x, y, until: performance.now() + FX.smokeMs };
      kick();
    },
    resize,
    destroy() {
      live = false;
      document.removeEventListener('visibilitychange', onVisibility);
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      parts = [];
      smoke = null;
    },
  };
}
