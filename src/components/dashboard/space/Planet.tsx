import type { Level } from '@/lib/levels';

/** Планета рівня. Рівень вищий — планета більша й складніша: A0 місяць, A1 океан, A2 і B2 з кільцями. */
const BANDS: Record<Level, string[]> = {
  A0: ['#f1dbe4', '#e2c3d2', '#d3aec2'],
  A1: ['#cfe6fb', '#9cc7f0', '#b7dcf6', '#7fb0e4'],
  A2: ['#fbeccb', '#f3d3a4', '#fdf1d6', '#eec39a', '#f8e0b8', '#e9b795', '#f6dcb6'],
  B1: ['#d9f3e8', '#a9dccb', '#e6f8f0', '#8ccfc4', '#c4ebdd', '#7fc3c0', '#b4e2d6', '#97d3cb'],
  B2: ['#e9defb', '#cdb7f3', '#f3e2f6', '#b79be9', '#e3c9f0', '#a98fe2', '#d2c1f5', '#9db4ec', '#c3b2f0'],
};
const GLOW: Record<Level, string> = { A0: '#ffa6d9', A1: '#8be9ff', A2: '#ffe9a0', B1: '#a5f0d8', B2: '#cdb4ff' };
const RINGS: Partial<Record<Level, [number, number, number, number][]>> = {
  A2: [[40, 9.5, 1.6, 0.55], [44, 10.6, 2.6, 0.8], [48, 11.6, 0.9, 0.5]],
  B2: [[38, 8, 0.8, 0.5], [42, 9, 1.8, 0.75], [46, 10, 0.8, 0.6], [49.5, 11, 1.2, 0.45]],
};
const CRATERS = [[-10, -6, 6], [9, 9, 4.5], [-7, 14, 3], [13, -10, 3], [1, -19, 2.4], [-19, 5, 2.2], [3, 2, 1.8], [16, 3, 1.6]];
const CLOUDS = 'M-26 -9q14 -7 30 -3q-12 1 -16 5q-8 2 -14 -2zM2 7q14 -5 26 0q-9 5 -20 4zM-20 17q9 -3 18 0q-8 3 -18 0zM6 -20q8 -2 14 1q-8 2 -14 -1z';

function Surface({ level }: { level: Level }) {
  if (level === 'A0')
    return (
      <>
        {CRATERS.map(([x, y, r]) => (
          <g key={`${x},${y}`}>
            <circle cx={x} cy={y} r={r} fill="#b98fa8" opacity=".38" />
            <circle cx={x + 0.8} cy={y + 1} r={+(r * 0.8).toFixed(2)} fill="#efd6e1" opacity=".55" />
          </g>
        ))}
      </>
    );
  if (level === 'A1')
    return (
      <g className="sd-spin" fill="#f4fbff" opacity=".55">
        {[-64, 0, 64].map((x) => (
          <path key={x} transform={`translate(${x} 0)`} d={CLOUDS} />
        ))}
      </g>
    );
  if (level === 'A2') return null;
  const [x, y, rx, ry, c] = level === 'B1' ? [-18, 9, 6, 2.8, '#f6fffb'] : [-14, -8, 7, 3, '#fbeaff'];
  return (
    <g className="sd-spin" fill={c as string} opacity=".78">
      <ellipse cx={x as number} cy={y as number} rx={rx as number} ry={ry as number} />
      <ellipse cx={(x as number) - 64} cy={y as number} rx={rx as number} ry={ry as number} />
    </g>
  );
}

export function Planet({ level, id, lit }: { level: Level; id: string; lit?: boolean }) {
  const bands = BANDS[level];
  const ring = (front: 0 | 1) =>
    (RINGS[level] ?? []).map(([a, b, w, o]) => (
      <path key={a} d={`M-${a} 0A${a} ${b} 0 0 ${front} ${a} 0`} fill="none" stroke={`url(#${id}r)`} strokeWidth={w} opacity={o} transform="rotate(-18)" />
    ));
  return (
    <svg aria-hidden="true" viewBox="-50 -50 100 100" className="sd-planet">
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1" gradientTransform="rotate(-14 .5 .5)">
          {bands.map((c, i) => (
            <stop key={i} offset={+(i / (bands.length - 1)).toFixed(3)} stopColor={c} />
          ))}
        </linearGradient>
        <radialGradient id={`${id}s`} cx=".32" cy=".27" r=".82">
          <stop offset="0" stopColor="#fff" stopOpacity=".6" />
          <stop offset=".35" stopColor="#fff" stopOpacity="0" />
          <stop offset=".6" stopColor="#2a2458" stopOpacity=".1" />
          <stop offset="1" stopColor="#2a2458" stopOpacity=".78" />
        </radialGradient>
        <radialGradient id={`${id}h`}>
          <stop offset=".58" stopColor={GLOW[level]} stopOpacity=".6" />
          <stop offset=".75" stopColor={GLOW[level]} stopOpacity=".16" />
          <stop offset="1" stopColor={GLOW[level]} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}r`}>
          <stop offset="0" stopColor="#fff" />
          <stop offset=".5" stopColor="#e8d2f2" />
          <stop offset="1" stopColor="#9a86cf" />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <circle r="30" />
        </clipPath>
      </defs>
      {lit && <circle r="49" fill={`url(#${id}h)`} />}
      {ring(1)}
      <g clipPath={`url(#${id}c)`}>
        <circle r="30" fill={`url(#${id}b)`} />
        <Surface level={level} />
        <circle r="30.5" fill={`url(#${id}s)`} />
      </g>
      <circle r="29.7" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth=".6" />
      {ring(0)}
    </svg>
  );
}
