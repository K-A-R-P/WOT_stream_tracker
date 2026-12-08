/** Генерує PNG-картку для Windows toast (hero image 364×180). */
export interface NoticeCard {
  title: string;
  caption: string;
  count: number;
  icon: string;
  kind: 'tokens' | 'reward';
}

const TANK_PATH =
  'M2952 3327 c-20 -31 -29 -35 -345 -124 l-324 -93 -839 10 c-461 5 -962 10 -1111 10 l-273 0 0 -35 0 -35 123 -1 c310 -1 2083 -45 2094 -52 6 -4 28 -36 48 -72 32 -57 44 -69 98 -98 l62 -32 -106 -3 -106 -3 -64 -67 -64 -66 -412 -36 c-489 -43 -469 -37 -516 -162 -28 -77 -34 -118 -17 -118 5 0 58 -44 117 -98 216 -195 464 -388 591 -459 l63 -36 1162 5 c1305 6 1187 -2 1314 82 84 55 274 228 387 351 l91 100 34 153 35 153 33 -6 c40 -7 43 7 13 65 -75 146 -133 160 -706 160 l-391 0 -7 111 c-8 124 -36 246 -65 288 -43 59 -199 94 -406 90 -99 -2 -100 -1 -115 25 l-15 26 -182 0 -181 0 -20 -33z';

function fit(g: CanvasRenderingContext2D, text: string, max: number): string {
  let value = text;
  while (g.measureText(value).width > max && value.length > 4) {
    value = `${value.slice(0, -2)}…`;
  }
  return value;
}

export async function buildNoticeImage(card: NoticeCard): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 364;
  canvas.height = 180;
  const g = canvas.getContext('2d');
  if (!g) return '';

  const bg = g.createLinearGradient(0, 0, 364, 180);
  bg.addColorStop(0, '#141c26');
  bg.addColorStop(1, '#05070a');
  g.fillStyle = bg;
  g.fillRect(0, 0, 364, 180);

  const glow = g.createRadialGradient(72, 74, 4, 72, 74, 150);
  glow.addColorStop(0, 'rgba(232,184,75,.22)');
  glow.addColorStop(1, 'rgba(232,184,75,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 364, 180);

  // Невеликий силует танка в правому нижньому куті
  try {
    g.save();
    g.translate(280, 180);
    g.scale(0.014, -0.014);
    g.fillStyle = 'rgba(232,184,75,.3)';
    g.fill(new Path2D(TANK_PATH));
    g.restore();
  } catch {
    /* Path2D недоступний — картка без танка */
  }

  // Рамка й кутові дужки
  g.strokeStyle = 'rgba(232,184,75,.65)';
  g.lineWidth = 2;
  g.strokeRect(3, 3, 358, 174);
  g.strokeStyle = '#ffd76a';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(3, 26); g.lineTo(3, 3); g.lineTo(26, 3);
  g.moveTo(338, 3); g.lineTo(361, 3); g.lineTo(361, 26);
  g.moveTo(3, 154); g.lineTo(3, 177); g.lineTo(26, 177);
  g.moveTo(338, 177); g.lineTo(361, 177); g.lineTo(361, 154);
  g.stroke();

  g.font = '800 10px "Segoe UI", sans-serif';
  g.fillStyle = 'rgba(232,184,75,.92)';
  g.fillText('WOT STREAM TRACKER', 18, 22);

  // Плашка з іконкою нагороди
  g.fillStyle = 'rgba(5,8,12,.88)';
  g.fillRect(18, 38, 100, 100);
  g.strokeStyle = '#e8b84b';
  g.lineWidth = 2;
  g.strokeRect(18, 38, 100, 100);
  if (card.icon) {
    const image = new Image();
    image.src = card.icon;
    try {
      await image.decode();
      g.drawImage(image, 28, 48, 80, 80);
    } catch {
      /* іконку не завантажено */
    }
  }

  const main = card.kind === 'tokens' ? `+${card.count}` : '★';
  g.font = '800 58px "Bahnschrift SemiCondensed", Impact, sans-serif';
  g.lineWidth = 6;
  g.strokeStyle = '#05070a';
  g.strokeText(main, 136, 98);
  g.fillStyle = '#ffd76a';
  g.fillText(main, 136, 98);

  g.font = '800 17px "Bahnschrift SemiCondensed", "Segoe UI", sans-serif';
  g.fillStyle = 'rgba(243,245,248,.88)';
  g.fillText(fit(g, card.caption, 210), 138, 126);

  g.font = '700 12px "Segoe UI", sans-serif';
  g.fillStyle = 'rgba(243,245,248,.5)';
  g.fillText(fit(g, card.title, 320), 18, 161);

  return canvas.toDataURL('image/png');
}
