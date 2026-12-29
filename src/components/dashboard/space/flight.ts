import type { Pt, SceneShape } from '@/lib/space-path';

/**
 * Перехід на новий рівень (Юра, 29.12.2026): космонавт застрибує в шатл → шатл летить шляхом → сідає на планету →
 * з планети вилітає феєрверк. Усе в координатах сцени; частинки — на полотні поверх SVG.
 */
export type FlightEls = {
  ship: SVGGElement;
  man: SVGGElement;
  tether: SVGPathElement;
  glow: SVGGElement;
  trail: SVGPathElement[];
  canvas: HTMLCanvasElement;
  shake: HTMLElement;
};
export type Pose = { x: number; y: number; a: number; s: number };

const COLORS = ['#ff9fd6', '#8be9ff', '#ffe9a0', '#cdb4ff', '#a5f0d8', '#ffffff'];
const COLORS_DAY = ['#e65fb0', '#3f9fe4', '#f0a93a', '#7c5cf0', '#2fb594', '#ff7fc4'];

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const inOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const out = (t: number) => 1 - (1 - t) ** 3;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const turn = (a: number, b: number, t: number) => {
  const d = ((b - a + 540) % 360) - 180;
  return a + d * t;
};
export const css = (p: Pose) => `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${p.a.toFixed(2)}) scale(${p.s.toFixed(3)})`;

/** Де висять шатл і космонавт, поки рівень триває */
export function idlePose(shape: SceneShape, f: number): { point: Pt; ship: Pose; man: Pose } {
  const k = shape.big ? 1.3 : 0.95;
  const p = shape.at(f);
  // біля правого краю чи верху — по інший бік від шляху, щоб нічого не обрізалось
  const x = Math.max(46 * k, Math.min(shape.w - 62 * k, p.x + (shape.big ? -6 : 14) * k));
  const up = p.y > 100 * k ? -1 : 1;
  return {
    point: p,
    ship: { x, y: p.y + up * 46 * k, a: -16, s: k },
    man: { x: Math.min(shape.w - 24 * k, x + 54 * k), y: p.y + up * 40 * k, a: 12, s: k * 0.92 },
  };
}

export function tetherPath(ship: Pose, man: Pose): string {
  const a = { x: ship.x + 12 * ship.s, y: ship.y - 2 * ship.s };
  const b = { x: man.x - 8 * man.s, y: man.y + 3 * man.s };
  return `M${a.x.toFixed(1)} ${a.y.toFixed(1)}Q${((a.x + b.x) / 2).toFixed(1)} ${(Math.max(a.y, b.y) + 20 * man.s).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
}

/** Посадка: зазвичай зверху; планета під самим краєм — збоку, щоб шатл лишився в кадрі */
export function landedPose(shape: SceneShape, planet: Pt, r: number): { ship: Pose; man: Pose; normal: number } {
  const k = shape.big ? 1.3 : 0.95;
  const tight = planet.y - r - 72 * k < 0 || (!shape.big && planet.y < 230);
  const deg = !tight ? -90 : planet.x > shape.w / 2 ? -158 : -30;
  const at = (g: number, h: number) => ({ x: planet.x + Math.cos((g * Math.PI) / 180) * (r + h), y: planet.y + Math.sin((g * Math.PI) / 180) * (r + h) });
  const side = deg === -90 || deg === -30 ? 1 : -1;
  const spread = ((side * 30 * k) / (r + 20)) * (180 / Math.PI);
  return { ship: { ...at(deg, 28 * k), a: deg, s: k }, man: { ...at(deg + spread, 20 * k), a: deg + spread + 90, s: k * 0.85 }, normal: deg };
}

type Spark = { x: number; y: number; vx: number; vy: number; life: number; max: number; c: string; r: number; g: number; drag: number; tail?: boolean };

export function runFlight(opts: {
  els: FlightEls;
  shape: SceneShape;
  from: number;
  to: number;
  radius: number;
  night: boolean;
  onLand: () => void;
  onEnd: () => void;
}): () => void {
  const { els, shape, from, to, radius, night } = opts;
  const start = idlePose(shape, from);
  const planet = shape.at(to);
  const land = landedPose(shape, planet, radius);
  const k = start.ship.s;
  const colors = night ? COLORS : COLORS_DAY;
  const ctx = els.canvas.getContext('2d');
  const box = els.canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  els.canvas.width = Math.round(box.width * dpr);
  els.canvas.height = Math.round(box.height * dpr);
  const scale = els.canvas.width / shape.w;
  const flame = els.ship.querySelector<SVGGElement>('.sd-flame');
  let sparks: Spark[] = [];

  const T = { board: 1300, burn: 2000, cruise: 4700, land: 6000, end: 10200 };
  // шатл іде над шляхом і відривається від нього за дві третини дороги до планети
  const leave = mix(from, to, 0.7);
  const cruise = (p: number) => {
    const f = mix(from, leave, p);
    const a = shape.at(f);
    const b = shape.at(Math.min(1, f + 0.012));
    const lift = mix(1, 0.35, p);
    return { x: a.x + (start.ship.x - start.point.x) * lift, y: a.y + (start.ship.y - start.point.y) * lift, a: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI };
  };
  const exit = cruise(1);
  const rad = (land.normal * Math.PI) / 180;
  const above = { x: land.ship.x + Math.cos(rad) * 70 * k, y: land.ship.y + Math.sin(rad) * 70 * k };

  const shipAt = (t: number): Pose => {
    if (t < T.board) return start.ship;
    if (t < T.burn) {
      const j = seg(t, T.board, T.burn) * 1.6;
      return { ...start.ship, x: start.ship.x + Math.sin(t / 17) * j, y: start.ship.y + Math.cos(t / 13) * j };
    }
    if (t < T.cruise) {
      const p = seg(t, T.burn, T.cruise);
      const c = cruise(p * p * (3 - 2 * p) * 0.35 + p * 0.65 * p);
      const w = clamp(p * 5);
      return { x: mix(start.ship.x, c.x, w), y: mix(start.ship.y, c.y, w), a: turn(start.ship.a, c.a, w), s: k };
    }
    const p = out(seg(t, T.cruise, T.land));
    const u = 1 - p;
    return {
      x: u * u * exit.x + 2 * u * p * above.x + p * p * land.ship.x,
      y: u * u * exit.y + 2 * u * p * above.y + p * p * land.ship.y,
      a: turn(exit.a, land.ship.a, inOut(clamp(p * 1.25))),
      s: k,
    };
  };

  const burst = (x: number, y: number, n: number, power: number) => {
    // спалах
    sparks.push({ x, y, vx: 0, vy: 0, life: 260, max: 260, c: night ? '#ffffff' : '#ffd9ef', r: 15 * k, g: 0, drag: 0 });
    const c1 = colors[Math.floor(Math.random() * colors.length)];
    const c2 = colors[Math.floor(Math.random() * colors.length)];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.12;
      const v = power * (i % 3 ? 1 : 0.55) * (0.9 + Math.random() * 0.2);
      const life = 1300 + Math.random() * 900;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, c: i % 2 ? c1 : c2, r: 2 * k, g: 26, drag: 1.5, tail: true });
    }
  };
  // ракети вилітають із планети одна за одною й розкриваються віялом
  const n = shape.big ? 9 : 7;
  const rockets = Array.from({ length: n }, (_, i) => {
    const wide = shape.big ? 230 : 120;
    const x = Math.max(40, Math.min(shape.w - 40, planet.x + ((i * 5) % n - (n - 1) / 2) * ((wide * 2) / n)));
    const y = Math.max(46, planet.y - radius - (shape.big ? 60 : 50) - ((i * 37) % 90));
    return { t0: T.land + 150 + i * 330, x, y: planet.y - radius < 90 ? 60 + ((i * 53) % (shape.big ? 220 : 190)) : y, done: false };
  });

  let raf = 0;
  let prev = 0;
  let t0 = 0;
  let landed = false;
  let stopped = false;
  const frame = (now: number) => {
    if (stopped) return;
    if (!t0) t0 = prev = now;
    const t = now - t0;
    const dt = Math.min(50, now - prev);
    prev = now;

    // 1. космонавт до люка
    const p = inOut(seg(t, 150, T.board - 100));
    if (t < T.board) {
      const hatch = { x: start.ship.x + 13 * k, y: start.ship.y - 4 * k };
      const m: Pose = {
        x: mix(start.man.x, hatch.x, p),
        y: mix(start.man.y, hatch.y, p) - Math.sin(p * Math.PI) * 26 * k,
        a: start.man.a - p * 60,
        s: mix(start.man.s, k * 0.22, p ** 1.6),
      };
      els.man.setAttribute('transform', css(m));
      els.man.style.opacity = String(1 - seg(t, T.board - 260, T.board - 80));
      els.tether.style.opacity = String(1 - seg(t, 100, 420));
    } else if (t < T.land + 500) els.man.style.opacity = '0';

    // 2–3. старт, політ, посадка
    const pose = shipAt(t);
    els.ship.setAttribute('transform', css(pose));
    const thrust = t < T.board ? 0 : t < T.burn ? out(seg(t, T.board, T.burn)) * 0.9 : t < T.cruise ? 1.15 : t < T.land ? mix(1, 0.55, seg(t, T.cruise, T.land)) : 0;
    if (flame) {
      flame.style.opacity = thrust ? '1' : '0';
      flame.style.transform = `translateX(${(-29 * (1 - thrust)).toFixed(1)}px) scaleX(${(thrust * (0.9 + Math.random() * 0.25)).toFixed(2)})`;
    }
    if (thrust) {
      const a = (pose.a * Math.PI) / 180;
      const calm = t > T.cruise;
      for (let i = 0; i < (t < T.burn ? 1 : 3); i++) {
        const life = calm ? 380 : 900;
        const back = 120 + Math.random() * 60;
        sparks.push({
          x: pose.x - Math.cos(a) * 34 * k + (Math.random() - 0.5) * 7,
          y: pose.y - Math.sin(a) * 34 * k + (Math.random() - 0.5) * 7,
          vx: -Math.cos(a) * back * 0.4 + (Math.random() - 0.5) * 18,
          vy: -Math.sin(a) * back * 0.4 + (Math.random() - 0.5) * 18,
          life,
          max: life,
          c: colors[Math.floor(Math.random() * 4)],
          r: (0.8 + Math.random() * 1.5) * k,
          g: 0,
          drag: 1.8,
        });
      }
    }
    const lit = t < T.burn ? from : t < T.cruise ? mix(from, leave, clamp(seg(t, T.burn, T.cruise) ** 1.6)) : mix(leave, to, seg(t, T.cruise, T.land));
    els.trail.forEach((x) => (x.style.strokeDasharray = `${(lit * 100).toFixed(2)} 200`));
    const g = shape.at(lit);
    els.glow.setAttribute('transform', `translate(${g.x.toFixed(1)} ${g.y.toFixed(1)})`);

    // 4. торкання: пил, поштовх, космонавт виходить
    if (t >= T.land && !landed) {
      landed = true;
      const side = rad + Math.PI / 2;
      for (let i = 0; i < 46; i++) {
        const dir = i % 2 ? 1 : -1;
        const v = 30 + Math.random() * 110;
        const life = 500 + Math.random() * 500;
        sparks.push({
          x: planet.x + Math.cos(rad) * radius,
          y: planet.y + Math.sin(rad) * radius,
          vx: Math.cos(side) * v * dir + Math.cos(rad) * v * 0.35,
          vy: Math.sin(side) * v * dir + Math.sin(rad) * v * 0.35,
          life,
          max: life,
          c: night ? '#f3e6ff' : '#b9a7ee',
          r: (1 + Math.random() * 1.8) * k,
          g: 0,
          drag: 3,
        });
      }
      els.shake.animate?.(
        [{ transform: 'none' }, { transform: 'translate(-5px,4px)' }, { transform: 'translate(4px,-3px)' }, { transform: 'translate(-2px,2px)' }, { transform: 'none' }],
        { duration: 420, easing: 'ease-out' }
      );
      opts.onLand();
    }
    if (t >= T.land + 500) {
      const q = out(seg(t, T.land + 500, T.land + 1200));
      const hop = Math.sin(q * Math.PI) * 22 * k;
      els.man.style.opacity = String(clamp(q * 3));
      els.man.setAttribute(
        'transform',
        css({ x: mix(land.ship.x, land.man.x, q) + Math.cos(rad) * hop, y: mix(land.ship.y, land.man.y, q) + Math.sin(rad) * hop, a: land.man.a, s: mix(k * 0.3, land.man.s, q) })
      );
    }

    // 5. феєрверк
    for (const r of rockets) {
      const q = seg(t, r.t0, r.t0 + 560);
      if (q <= 0 || r.done) continue;
      const e = out(q);
      const x = mix(planet.x, r.x, e);
      const y = mix(planet.y, r.y, e);
      sparks.push({ x, y, vx: (Math.random() - 0.5) * 14, vy: 24, life: 360, max: 360, c: night ? '#fff3c4' : '#f0a93a', r: 1.4 * k, g: 0, drag: 1 });
      if (q >= 1) {
        r.done = true;
        burst(r.x, r.y, shape.big ? 84 : 54, shape.big ? 235 : 150);
      }
    }

    if (ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, els.canvas.width, els.canvas.height);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.globalCompositeOperation = night ? 'lighter' : 'source-over';
      ctx.lineCap = 'round';
      const s = dt / 1000;
      sparks = sparks.filter((q) => (q.life -= dt) > 0);
      for (const q of sparks) {
        const d = Math.exp(-q.drag * s);
        q.vx *= d;
        q.vy = q.vy * d + q.g * s;
        q.x += q.vx * s;
        q.y += q.vy * s;
        ctx.globalAlpha = Math.min(1, (q.life / q.max) * 1.4);
        if (q.tail) {
          ctx.strokeStyle = q.c;
          ctx.lineWidth = q.r;
          ctx.beginPath();
          ctx.moveTo(q.x - q.vx * 0.07, q.y - q.vy * 0.07);
          ctx.lineTo(q.x, q.y);
          ctx.stroke();
        } else {
          ctx.fillStyle = q.c;
          ctx.beginPath();
          ctx.arc(q.x, q.y, q.r, 0, 7);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    if (t < T.end || sparks.length) raf = requestAnimationFrame(frame);
    else opts.onEnd();
  };
  raf = requestAnimationFrame(frame);
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
  };
}
