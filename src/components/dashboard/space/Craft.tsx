/** Космонавт і шатл дашборда. Обидва намальовані навколо (0,0); шатл дивиться носом праворуч. */

export function CraftDefs({ id }: { id: string }) {
  return (
    <>
      <linearGradient id={`${id}hull`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset=".55" stopColor="#e9e4f8" />
        <stop offset="1" stopColor="#a99fd2" />
      </linearGradient>
      <linearGradient id={`${id}wing`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#cfc6ee" />
        <stop offset="1" stopColor="#8376bd" />
      </linearGradient>
      <linearGradient id={`${id}fire`} x1="1" y1="0" x2="0" y2="0">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset=".25" stopColor="#ffe9a0" />
        <stop offset=".6" stopColor="#ff9fd6" stopOpacity=".85" />
        <stop offset="1" stopColor="#a894f5" stopOpacity="0" />
      </linearGradient>
      <radialGradient id={`${id}suit`} cx=".35" cy=".25" r=".95">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset=".6" stopColor="#e6e1f6" />
        <stop offset="1" stopColor="#a79dd0" />
      </radialGradient>
      <linearGradient id={`${id}visor`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#6fd3f2" />
        <stop offset=".4" stopColor="#4a4390" />
        <stop offset=".8" stopColor="#2a2458" />
        <stop offset="1" stopColor="#f3a6d3" />
      </linearGradient>
    </>
  );
}

export function Shuttle({ id }: { id: string }) {
  return (
    <>
      <g className="sd-flame">
        <path d="M-29 -5Q-52 -4 -66 0Q-52 4 -29 5z" fill={`url(#${id}fire)`} />
        <path d="M-29 -2.4Q-40 -2 -48 0Q-40 2 -29 2.4z" fill="#fff" opacity=".85" />
      </g>
      {/* дальнє крило, кіль */}
      <path d="M-22 -7L-31 -20L-21 -20L-8 -8z" fill={`url(#${id}wing)`} />
      <path d="M-31 -20L-21 -20L-19.6 -18.2L-29.9 -18.2z" fill="#f3a6d3" />
      {/* сопла */}
      <path d="M-26 -5.5L-31 -7L-31 -1L-26 -1.5zM-26 1.5L-31 1L-31 7L-26 5.5z" fill="#6a5fa3" />
      {/* корпус */}
      <path d="M-27 -7.5C-12 -10 8 -10.5 19 -8C27 -6 33 -2.5 35 1C32 5 24 7.5 15 8L-27 8z" fill={`url(#${id}hull)`} />
      <path d="M-27 4.5C-6 5.5 16 5.5 34.3 2.2C31 5.6 24 7.5 15 8L-27 8z" fill="#5a4f96" opacity=".85" />
      {/* вантажний відсік, лінія */}
      <path d="M-20 -8.2C-8 -9.6 4 -9.7 12 -9" fill="none" stroke="#8fd9f5" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M-18 -4.5H8M-18 -8V1M-5 -9V1M8 -9V1" fill="none" stroke="#9d92c9" strokeWidth=".5" opacity=".7" />
      {/* люк і вікна кабіни */}
      <rect x="10.5" y="-4.5" width="5" height="7" rx="1.8" fill="#d9d2f0" stroke="#8376bd" strokeWidth=".6" />
      <path d="M19 -6.5L24.5 -4.8L24 -2.2L18.6 -2.8zM25.6 -4.3L29.3 -2.3L28 -1L25.2 -1.9z" fill={`url(#${id}visor)`} />
      {/* ближнє крило */}
      <path d="M6 3L-24 14L-31 14L-26 3z" fill={`url(#${id}wing)`} />
      <path d="M-24 14L-31 14L-30 11.8L-18 11.8z" fill="#f3a6d3" />
      <path d="M-27 -7.5C-12 -10 8 -10.5 19 -8" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth=".7" />
    </>
  );
}

export function Astronaut({ id }: { id: string }) {
  const limb = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const parts = ['M-4 9L-6.5 16L-4.5 22.5', 'M4 9L7.5 15L5 21'];
  return (
    <>
      {/* ранець */}
      <rect x="-9.5" y="-7" width="19" height="17" rx="4" fill="#8e84bf" />
      {parts.map((d) => (
        <g key={d}>
          <path d={d} {...limb} stroke="#9c92c8" strokeWidth="6.8" />
          <path d={d} {...limb} stroke="#ece8f9" strokeWidth="5.4" />
        </g>
      ))}
      <path d="M-7 21.5L-2.5 23.2M2.8 20.2L7.4 22" {...limb} stroke="#6a5fa3" strokeWidth="3.6" />
      {/* ліва рука */}
      <path d="M-7 -3L-12.5 2L-11 8" {...limb} stroke="#9c92c8" strokeWidth="6" />
      <path d="M-7 -3L-12.5 2L-11 8" {...limb} stroke="#ece8f9" strokeWidth="4.7" />
      <circle cx="-10.9" cy="8.6" r="2.7" fill="#f3a6d3" />
      {/* права рука махає */}
      <g className="sd-wave">
        <path d="M7 -3L13 -5.5L15.5 -12" {...limb} stroke="#9c92c8" strokeWidth="6" />
        <path d="M7 -3L13 -5.5L15.5 -12" {...limb} stroke="#ece8f9" strokeWidth="4.7" />
        <circle cx="15.7" cy="-13" r="2.7" fill="#f3a6d3" />
      </g>
      {/* тулуб */}
      <path d="M-7.5 -5.5Q0 -8 7.5 -5.5L7.8 8Q0 12.5 -7.8 8z" fill={`url(#${id}suit)`} />
      <path d="M-7.7 6.2Q0 9.6 7.7 6.2" fill="none" stroke="#a894f5" strokeWidth="1.5" />
      <rect x="-4" y="-2" width="8" height="5" rx="1.3" fill="#5a4f96" />
      <circle cx="-2" cy=".5" r=".9" fill="#8be9ff" />
      <path d="M.3 -.3H2.7M.3 1.4H2" stroke="#ffd3f0" strokeWidth=".7" strokeLinecap="round" />
      {/* шолом */}
      <circle cy="-14" r="9.6" fill={`url(#${id}suit)`} />
      <path d="M-6.7 -14.5C-6.7 -19 -3 -20.3 .8 -20.3C5 -20.3 7.2 -17.8 7.2 -14.3C7.2 -10.3 4.2 -8.6 .3 -8.6C-3.8 -8.6 -6.7 -10.6 -6.7 -14.5z" fill={`url(#${id}visor)`} />
      <path d="M-4.3 -15.8C-3.7 -18 -2 -18.9 .2 -18.9" fill="none" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" opacity=".85" />
    </>
  );
}
