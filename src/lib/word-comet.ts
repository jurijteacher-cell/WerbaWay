/**
 * Слово падає зіркою в кнопку «Слово» з плюсиком (Юра, 29.12.2026): мальована зірка з шлейфом
 * у кольорах сайту. Декорація: дотиків не перехоплює, збереження не чекає, менше секунди.
 */
type Box = { left: number; top: number; right: number; bottom: number };

const INK = '#1c2348';
const STAR = '#ffd75e';
const TAIL = '#a98bf2';
const CORE = '#ffb6db';
const FLY_MS = 820;
const LAND_MS = 380;

/** куди летіти: плюсик дока → вкладка «Слова» відкритого дока → кнопка вибору слова внизу */
function target(): HTMLElement | null {
  for (const q of ['[data-testid="dock-add-word"]', '[data-comet="words"]', '[data-testid="word-mode"]']) {
    const el = document.querySelector<HTMLElement>(q);
    if (el && el.getClientRects().length) return el;
  }
  return null;
}

function bump(el: HTMLElement) {
  el.classList.remove('ww-comet-hit');
  void el.offsetWidth; // щоб анімація програлась і вдруге поспіль
  el.classList.add('ww-comet-hit');
  setTimeout(() => el.classList.remove('ww-comet-hit'), 600);
}

export function flyWord(text: string, from: Box) {
  const el = target();
  if (!el) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return bump(el);
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  if (!g) return bump(el);
  const W = window.innerWidth;
  const H = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  canvas.className = 'ww-comet';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);

  const small = W < 640;
  const R = small ? 15 : 18;
  const a = { x: (from.left + from.right) / 2, y: (from.top + from.bottom) / 2 };
  const box = el.getBoundingClientRect();
  const b = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  // дуга: спершу трохи вгору, тоді падає в кнопку
  const c = { x: a.x + (b.x - a.x) * 0.45, y: Math.max(24, Math.min(a.y, b.y) - Math.min(150, dist * 0.32)) };
  const len = Math.min(small ? 130 : 210, dist * 0.6) / dist;
  const at = (s: number) => {
    const k = Math.min(1, Math.max(0, s));
    const m = 1 - k;
    return { x: m * m * a.x + 2 * m * k * c.x + k * k * b.x, y: m * m * a.y + 2 * m * k * c.y + k * k * b.y };
  };
  const dir = (s: number) => {
    const p = at(Math.min(1, s + 0.01));
    const q = at(Math.max(0, Math.min(1, s + 0.01) - 0.02));
    return Math.atan2(p.y - q.y, p.x - q.x);
  };
  const font = `600 ${small ? 17 : 19}px ${getComputedStyle(document.body).fontFamily}`;

  /** «рука тремтить»: контур трохи змінюється 12 разів на секунду, як у мальованому мультику */
  const wobble = (i: number, frame: number) => Math.sin(i * 12.9898 + frame * 78.233) * 1.1;

  const tail = (head: number, end: number, frame: number) => {
    const span = head - end;
    if (span * dist < 12) return;
    const half = R * 0.95 * Math.min(1, (span * dist) / 70);
    // u: 0 — біля зірки, 1 — кінчик; v: поперек шлейфа
    const pt = (u: number, v: number, i: number) => {
      const s = head - u * span;
      const p = at(s);
      const n = dir(s) + Math.PI / 2;
      const w = half * v * (0.55 + 0.6 * u) + wobble(i, frame);
      return [p.x + Math.cos(n) * w, p.y + Math.sin(n) * w] as const;
    };
    const line = (pts: (readonly [number, number])[], close: boolean) => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      if (close) g.closePath();
    };
    const edge = (u0: number, u1: number, v: number, seed: number) =>
      Array.from({ length: 9 }, (_, i) => pt(u0 + ((u1 - u0) * i) / 8, v, seed + i * 0.13));
    const flame = (k: number) => [
      ...edge(0.04, 1 * k, -1 * k, 1),
      pt(0.62 * k, -0.35 * k, 3),
      pt(0.82 * k, 0.05, 4),
      pt(0.56 * k, 0.35 * k, 5),
      ...edge(0.9 * k, 0.04, 1 * k, 6),
    ];
    g.fillStyle = TAIL;
    line(flame(1), true);
    g.fill();
    g.fillStyle = CORE;
    line(flame(0.58), true);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = small ? 1.8 : 2.2;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const [u0, u1, v] of [[0.12, 0.94, -1.08], [0.08, 0.84, 1.08], [0.5, 0.86, -0.12]] as const) {
      line(edge(u0, u1, v, 20 + v), false);
      g.stroke();
    }
  };

  const star = (x: number, y: number, r: number, rot: number, frame: number) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const q = rot + (i * Math.PI) / 5;
      const k = (i % 2 ? r * 0.46 : r) + wobble(i, frame) * 0.7;
      g[i ? 'lineTo' : 'moveTo'](x + Math.cos(q) * k, y + Math.sin(q) * k);
    }
    g.closePath();
    g.fillStyle = STAR;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = small ? 2 : 2.6;
    g.lineJoin = 'round';
    g.stroke();
  };

  let t0 = 0;
  let hit = false;
  const done = () => canvas.remove();
  const guard = setTimeout(done, FLY_MS + LAND_MS + 1500); // вкладку сховали посеред польоту
  const frameFn = (now: number) => {
    t0 ||= now;
    const ms = now - t0;
    const boil = Math.floor(ms / 80);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const t = Math.min(1, ms / FLY_MS);
    const head = Math.pow(t, 1.7); // падає з прискоренням
    if (ms < FLY_MS) {
      const p = at(head);
      tail(head, Math.max(0, head - len), boil);
      star(p.x, p.y, R * Math.min(1, 0.2 + t * 3), t * 7, boil);
      // саме слово: відривається від тексту й згортається в зірку
      const w = 1 - Math.min(1, t / 0.42);
      if (w > 0) {
        g.save();
        g.translate(p.x, p.y - R * 1.5 * (1 - w) - 2);
        g.scale(0.5 + 0.5 * w, 0.5 + 0.5 * w);
        g.globalAlpha = Math.min(1, w * 1.6);
        g.font = font;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineWidth = 5;
        g.lineJoin = 'round';
        g.strokeStyle = '#fff';
        g.strokeText(text, 0, 0);
        g.fillStyle = '#5433bd';
        g.fillText(text, 0, 0);
        g.restore();
      }
    } else {
      if (!hit) {
        hit = true;
        if (el.isConnected) bump(el);
      }
      const k = Math.min(1, (ms - FLY_MS) / LAND_MS);
      // шлейф втягується в кнопку, навколо — кілька іскор
      tail(1, 1 - len * Math.max(0, 1 - k * 2.2), boil);
      g.globalAlpha = 1 - k;
      for (let i = 0; i < 6; i++) {
        const q = -Math.PI / 2 + ((i - 2.5) * Math.PI) / 4.2 + (b.x > W - 80 ? -0.9 : 0);
        const d = R * (0.9 + 2.1 * Math.sqrt(k));
        star(b.x + Math.cos(q) * d, b.y + Math.sin(q) * d, R * 0.3, q + k * 3, boil);
      }
      g.globalAlpha = 1;
      if (k >= 1) {
        clearTimeout(guard);
        return done();
      }
    }
    requestAnimationFrame(frameFn);
  };
  requestAnimationFrame(frameFn);
}
