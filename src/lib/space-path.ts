/** Геометрія «Твого шляху» на дашборді: плавна крива через планети й точка на ній за часткою довжини. */
import type { Level } from '@/lib/levels';

export type Pt = { x: number; y: number };
export type SceneShape = { w: number; h: number; d: string; len: number; at: (f: number) => Pt; radii: number[]; big: boolean };

const WIDE: [number, number][] = [[62, 385], [220, 325], [400, 390], [560, 290], [700, 335], [800, 205], [930, 250], [1065, 70]];
const TALL: [number, number][] = [[40, 562], [200, 525], [300, 460], [170, 405], [48, 340], [170, 285], [290, 255], [215, 185], [120, 150]];

function build(points: [number, number][], w: number, h: number, radii: number[]): SceneShape {
  const P = [points[0], ...points, points[points.length - 1]];
  const pts: Pt[] = [];
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < P.length - 2; i++) {
    const [a, b, c, e] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const p1 = [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6];
    const p2 = [c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6];
    d += `C${p1[0].toFixed(1)} ${p1[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)} ${c[0]} ${c[1]}`;
    for (let k = 0; k < 120; k++) {
      const t = k / 120;
      const u = 1 - t;
      const f = (j: 0 | 1) => u ** 3 * b[j] + 3 * u * u * t * p1[j] + 3 * u * t * t * p2[j] + t ** 3 * c[j];
      pts.push({ x: f(0), y: f(1) });
    }
  }
  const last = points[points.length - 1];
  pts.push({ x: last[0], y: last[1] });
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const len = L[L.length - 1];
  const at = (f: number): Pt => {
    const s = Math.max(0, Math.min(1, f)) * len;
    let lo = 0;
    let hi = L.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (L[m] < s) lo = m + 1;
      else hi = m;
    }
    return pts[lo];
  };
  return { w, h, d, len, at, radii, big: w > 600 };
}

export const SHAPES = {
  wide: build(WIDE, 1120, 470, [19, 26, 35, 45, 58]),
  tall: build(TALL, 350, 620, [16, 20, 26, 32, 40]),
};

/** Скільки місця на шляху займає рівень: більше тем — довший відрізок. */
export type LevelCount = { level: Level; total: number; mastered: number; started: number };

export type PathLayout = {
  /** частка шляху, де стоїть планета рівня */
  planets: number[];
  /** точки тем: частка шляху й номер теми в рівні */
  dots: { f: number; level: number; i: number }[];
  /** де учень зараз */
  here: (level: number, share: number) => number;
};

export function layout(shape: SceneShape, counts: LevelCount[]): PathLayout {
  const W = counts.map((c) => 50 + c.total * 7);
  const sum = W.reduce((a, b) => a + b, 0);
  const planets: number[] = [];
  const spans: [number, number][] = [];
  let cum = 0;
  counts.forEach((c, i) => {
    const a = cum / sum;
    cum += W[i];
    planets.push(a);
    const from = a + (shape.radii[i] + 8) / shape.len;
    const to = cum / sum - (i < counts.length - 1 ? (shape.radii[i + 1] + 8) / shape.len : 0);
    spans.push([from, to]);
  });
  const dots = counts.flatMap((c, l) => Array.from({ length: c.total }, (_, i) => ({ level: l, i, f: spans[l][0] + ((spans[l][1] - spans[l][0]) * (i + 0.5)) / c.total })));
  return { planets, dots, here: (l, share) => spans[l][0] + (spans[l][1] - spans[l][0]) * Math.max(0, Math.min(1, share)) };
}

/** Однакова «випадковість» на сервері й у браузері — зорі не стрибають після завантаження. */
export function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}
