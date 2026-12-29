'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '@/i18n/client';
import { LEVELS, type Level } from '@/lib/levels';
import { layout, rng, SHAPES, type LevelCount } from '@/lib/space-path';
import { Astronaut, CraftDefs, Shuttle } from './Craft';
import { css, idlePose, landedPose, runFlight, tetherPath } from './flight';
import { Planet } from './Planet';

/** Клік по планеті відкриває теми цього рівня нижче на сторінці (LevelTopics слухає) */
export const PICK_LEVEL = 'ww-pick-level';

type Next = { slug: string; title: string; kind: 'new' | 'continue' } | null;
type Props = {
  counts: LevelCount[];
  level: Level;
  /** рівень, з якого учень щойно перейшов: показуємо політ */
  flightFrom: Level | null;
  night: boolean;
  polish: boolean;
  lessonsDone: number;
  next: Next;
  /** після посадки запам'ятати, що учень політ бачив */
  self: boolean;
  /** рівень, який треба мовчки запам'ятати (перший вхід — без анімації) */
  remember: Level | null;
};

const share = (c: LevelCount) => (c.total ? (c.mastered + c.started) / c.total : 0);
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const saveSeen = (level: Level) =>
  void fetch('/api/learn/level-seen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level }) }).catch(() => {});

export function Scene(props: Props) {
  const { counts, level, flightFrom, polish, lessonsDone, next, self, remember, night } = props;
  const t = useT();
  // політ: null — не летимо; число росте з кожним запуском
  const [run, setRun] = useState(0);
  const [from, setFrom] = useState<Level | null>(flightFrom);
  const [phase, setPhase] = useState<'idle' | 'flying' | 'landed'>(flightFrom ? 'flying' : 'idle');

  useEffect(() => {
    if (remember) saveSeen(remember);
    if (!flightFrom) return;
    if (calm()) {
      setPhase('landed');
      if (self) saveSeen(level);
      return;
    }
    const id = setTimeout(() => setRun(1), 700);
    return () => clearTimeout(id);
    // лише на вході на сторінку
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown: Level = phase === 'flying' && from ? from : level;
  const cur = counts[LEVELS.indexOf(shown)];
  const replay = () => {
    const i = LEVELS.indexOf(level);
    setFrom(LEVELS[Math.max(0, i - 1)]);
    setPhase(calm() ? 'landed' : 'flying');
    setRun((r) => r + 1);
  };

  const head = (
    <>
      <h1 className="sd-kicker">{t('Твій рівень')}</h1>
      <div className="sd-level">
        <span key={shown} className="sd-level-name">
          {shown}
        </span>
        <span className="sd-level-sub">
          {polish ? (
            <>
              {t('{n} з {total} тем', { n: cur.mastered, total: cur.total })}
              <br />
              {t('засвоєно')}
            </>
          ) : (
            t('пройдено уроків: {n}', { n: lessonsDone })
          )}
        </span>
      </div>
    </>
  );
  const go = next && (
    <Link href={`/learn/${next.slug}`} className="sd-btn sd-go">
      <span className="sd-go-kind">{next.kind === 'new' ? t('Почати урок') : t('Продовжити урок')}</span>
      <span className="sd-go-title">{next.title}</span>
    </Link>
  );

  return (
    <div>
      <section aria-label={t('Твій шлях')} className={`sd-scene ${night ? 'is-night' : 'is-day'}`}>
        <div className="sd-head">
          {head}
          <div className="sd-wide">{go}</div>
        </div>
        {(['wide', 'tall'] as const).map((kind) => (
          <Sky
            key={kind}
            kind={kind}
            {...props}
            run={run}
            from={from}
            phase={phase}
            onLand={() => {
              setPhase('landed');
              if (self && flightFrom) saveSeen(level);
            }}
          />
        ))}
        {phase === 'landed' && (
          <p role="status" className="sd-arrived">
            {t('Новий рівень: {level}', { level })}
          </p>
        )}
        {!self && level !== 'A0' && phase !== 'flying' && (
          <button type="button" className="sd-btn is-quiet sd-replay" onClick={replay}>
            {t('Показати політ')}
          </button>
        )}
      </section>
      <div className="sd-tall sd-go-below">{go}</div>
    </div>
  );
}

function Sky({ kind, counts, level, night, polish, run, from, phase, onLand }: Props & { kind: 'wide' | 'tall'; run: number; from: Level | null; phase: 'idle' | 'flying' | 'landed'; onLand: () => void }) {
  const t = useT();
  const shape = SHAPES[kind];
  const { w, h, d, big } = shape;
  const id = `sd${kind[0]}${night ? 'n' : 'd'}`;
  const li = LEVELS.indexOf(level);
  const lay = useMemo(() => layout(shape, counts), [shape, counts]);
  const at = (l: number, s: number) => lay.here(l, s);
  const startOf = (f: Level) => Math.min(at(LEVELS.indexOf(f), share(counts[LEVELS.indexOf(f)])), lay.planets[li] - 0.13);
  // перший кадр малюється на сервері; далі шатл і космонавта рухає flight.ts напряму
  const f0 = useRef(from ? Math.max(0.01, startOf(from)) : at(li, polish ? share(counts[li]) : 0)).current;
  const pose = idlePose(shape, f0);

  const root = useRef<HTMLDivElement>(null);
  const ship = useRef<SVGGElement>(null);
  const man = useRef<SVGGElement>(null);
  const tether = useRef<SVGPathElement>(null);
  const glow = useRef<SVGGElement>(null);
  const trail = useRef<(SVGPathElement | null)[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);

  // без анімації (prefers-reduced-motion) — одразу стоїмо на планеті
  useEffect(() => {
    if (phase !== 'landed' || !calm()) return;
    const p = landedPose(shape, shape.at(lay.planets[li]), shape.radii[li]);
    ship.current?.setAttribute('transform', css(p.ship));
    man.current?.setAttribute('transform', css(p.man));
    if (tether.current) tether.current.style.opacity = '0';
    trail.current.forEach((x) => x && (x.style.strokeDasharray = `${(lay.planets[li] * 100).toFixed(2)} 200`));
  }, [phase, shape, lay, li]);

  useEffect(() => {
    if (!run || !from || !root.current || calm()) return;
    // друга сцена (телефон чи комп'ютер) схована — летить лише видима
    if (!root.current.offsetWidth) return;
    const el = { ship: ship.current, man: man.current, tether: tether.current, glow: glow.current, canvas: canvas.current };
    if (!el.ship || !el.man || !el.tether || !el.glow || !el.canvas) return;
    root.current.closest('section')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    setLive(true);
    const f = Math.max(0.01, startOf(from));
    const p = idlePose(shape, f);
    el.ship.setAttribute('transform', css(p.ship));
    el.man.setAttribute('transform', css(p.man));
    el.man.style.opacity = '1';
    el.tether.setAttribute('d', tetherPath(p.ship, p.man));
    return runFlight({
      els: { ship: el.ship, man: el.man, tether: el.tether, glow: el.glow, canvas: el.canvas, trail: trail.current.filter((x): x is SVGPathElement => !!x), shake: root.current },
      shape,
      from: f,
      to: lay.planets[li],
      radius: shape.radii[li],
      night,
      onLand,
      onEnd: () => setLive(false),
    });
    // один запуск = одна зміна run
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  const stars = useMemo(() => {
    if (!night) return [];
    const R = rng(big ? 31 : 57);
    return Array.from({ length: big ? 120 : 75 }, () => ({
      x: Math.round(R() * w),
      y: Math.round(R() * h * 0.9),
      r: [0.5, 0.6, 0.8, 0.8, 1.2][Math.floor(R() * 5)],
      o: +(0.35 + R() * 0.55).toFixed(2),
      tw: R() < 0.25 ? +(R() * 5).toFixed(1) : null,
    }));
  }, [night, big, w, h]);

  const line = night ? '#fff' : '#6f5fc0';
  const rr = w * 1.9;
  const top = h - (big ? 34 : 26);
  return (
    <div ref={root} className={`sd-sky sd-${kind}${live ? ' is-live' : ''}`} style={{ aspectRatio: `${w} / ${h}` }}>
      <svg aria-hidden="true" viewBox={`0 0 ${w} ${h}`} className="sd-fill">
        <defs>
          <linearGradient id={`${id}k`} x1="0" y1="0" x2="0" y2="1">
            {(night ? ['#2f2c57', '#4d4781', '#8d78ad'] : ['#dfe3fb', '#ece3fa', '#fbe3ec']).map((c, i) => (
              <stop key={c} offset={[0, 0.55, 1][i]} stopColor={c} />
            ))}
          </linearGradient>
          {[['0', '#d79be0', night ? 0.34 : 0.4], ['1', '#7fd0ee', night ? 0.25 : 0.45], ['2', night ? '#fff' : '#8a6cf0', 1]].map(([n, c, o]) => (
            <radialGradient key={n} id={`${id}${n}`}>
              <stop offset="0" stopColor={c as string} stopOpacity={o as number} />
              <stop offset="1" stopColor={c as string} stopOpacity="0" />
            </radialGradient>
          ))}
          <linearGradient id={`${id}l`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={w * 0.62} y2="0">
            {(night ? ['#ff9fd6', '#8be9ff', '#fff3b8'] : ['#e65fb0', '#4fa8e8', '#8a6cf0']).map((c, i) => (
              <stop key={c} offset={i / 2} stopColor={c} />
            ))}
          </linearGradient>
        </defs>
        <rect width={w} height={h} fill={`url(#${id}k)`} />
        <ellipse cx={w * 0.72} cy={h * 0.35} rx={w * 0.42} ry={h * 0.5} fill={`url(#${id}0)`} />
        <ellipse cx={w * 0.2} cy={h * 0.75} rx={w * 0.45} ry={h * 0.42} fill={`url(#${id}1)`} />
        {stars.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#fff" opacity={s.o} className={s.tw == null ? undefined : 'sd-tw'} style={s.tw == null ? undefined : { animationDelay: `-${s.tw}s` }} />
        ))}
        {[0.55, 0.78, 1.02].map((q) => (
          <ellipse key={q} cx={w * 1.02} cy={h * 1.25} rx={w * q} ry={h * q * 1.25} fill="none" stroke={line} strokeOpacity=".13" />
        ))}
        <circle cx={w * 0.45} cy={top + rr} r={rr} fill={night ? '#3b3566' : '#fff'} opacity=".72" />
        <circle cx={w * 0.45} cy={top + rr} r={rr} fill="none" stroke={night ? '#ffd3f0' : '#cdbcf7'} strokeOpacity=".8" strokeWidth="1.2" />
        <path d={d} fill="none" stroke={line} strokeOpacity=".22" />
        {[[18, 0.1], [9, 0.2], [4, 0.4], [1.4, 1]].map(([sw, o], i) => (
          <path
            key={sw}
            ref={(x) => {
              trail.current[i] = x;
            }}
            d={d}
            pathLength={100}
            fill="none"
            stroke={`url(#${id}l)`}
            strokeOpacity={o}
            strokeWidth={sw}
            strokeLinecap="round"
            style={{ strokeDasharray: `${(f0 * 100).toFixed(2)} 200` }}
            className="sd-trail"
          />
        ))}
        {polish &&
          lay.dots.map((q) => {
            const c = counts[q.level];
            const p = shape.at(q.f);
            const past = q.level < li;
            const done = past || q.i < c.mastered;
            const doing = !done && q.i < c.mastered + c.started;
            const fill = done ? (night ? '#fff' : '#6a4fd8') : doing ? (night ? '#ffe9a0' : '#a78ff0') : night ? '#fff' : '#6f5fc0';
            return <circle key={`${q.level}-${q.i}`} cx={+p.x.toFixed(1)} cy={+p.y.toFixed(1)} r={done ? 2 : 1.7} fill={fill} opacity={done ? 1 : doing ? 0.9 : 0.4} />;
          })}
        <g ref={glow} transform={`translate(${pose.point.x.toFixed(1)} ${pose.point.y.toFixed(1)})`}>
          <circle r="22" fill={`url(#${id}2)`} opacity=".5" className="sd-pulse" />
          <circle r="4" fill={night ? '#fff' : '#6a4fd8'} />
        </g>
      </svg>
      {LEVELS.map((l, i) => {
        const p = shape.at(lay.planets[i]);
        const z = (shape.radii[i] * 100) / 30;
        return (
          <button
            key={l}
            type="button"
            className={`sd-planet-btn${phase === 'landed' && i === li ? ' is-arrived' : ''}`}
            aria-label={t('Теми рівня {level}', { level: l })}
            disabled={!polish}
            onClick={() => window.dispatchEvent(new CustomEvent(PICK_LEVEL, { detail: l }))}
            style={{ left: `${((p.x / w) * 100).toFixed(2)}%`, top: `${((p.y / h) * 100).toFixed(2)}%`, width: `${((z / w) * 100).toFixed(2)}%` }}
          >
            <Planet level={l} id={`${id}${l}`} lit={i <= li} />
            <span>{l}</span>
          </button>
        );
      })}
      <canvas ref={canvas} aria-hidden="true" className="sd-fill sd-sparks" />
      {/* шатл і космонавт — поверх планет, дотиків не перехоплюють */}
      <svg aria-hidden="true" viewBox={`0 0 ${w} ${h}`} className="sd-fill sd-craft">
        <defs>
          <CraftDefs id={id} />
        </defs>
        <path ref={tether} d={tetherPath(pose.ship, pose.man)} fill="none" stroke={night ? '#fff' : '#8376bd'} strokeWidth={big ? 1.4 : 1.1} strokeOpacity=".75" className="sd-bob" />
        <g ref={ship} transform={css(pose.ship)}>
          <g className="sd-bob">
            <Shuttle id={id} />
          </g>
        </g>
        <g ref={man} transform={css(pose.man)}>
          <g className="sd-float">
            <Astronaut id={id} />
          </g>
        </g>
      </svg>
    </div>
  );
}
