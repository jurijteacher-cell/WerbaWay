'use client';

import { useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n/client';
import { LEVELS, levelRank, type Level } from '@/lib/levels';
import type { LevelTopic } from '@/lib/student-dashboard';
import { Planet } from './Planet';
import { PICK_LEVEL } from './Scene';

const SHORT = 8;

export function LevelTopics({ topics, level }: { topics: Record<Level, LevelTopic[]>; level: Level }) {
  const t = useT();
  const [sel, setSel] = useState<Level>(level);
  const [all, setAll] = useState(false);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const on = (e: Event) => {
      setSel((e as CustomEvent<Level>).detail);
      setAll(false);
      box.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    window.addEventListener(PICK_LEVEL, on);
    return () => window.removeEventListener(PICK_LEVEL, on);
  }, []);
  const list = topics[sel];
  // нижчі рівні: теми, яких у вправах не було, — не «попереду», учень їх просто не проходив тут
  const label = { done: t('Засвоєно'), doing: t('У роботі'), next: levelRank(sel) < levelRank(level) ? t('Ще не вправляли') : t('Попереду') };
  return (
    <section ref={box} className="sd-card sd-topics">
      <div className="sd-row">
        <h2 className="sd-h2">{t('Теми рівня {level}', { level: sel })}</h2>
        <div className="sd-tabs">
          {LEVELS.map((l, i) => (
            <button
              key={l}
              type="button"
              className="sd-tab"
              aria-pressed={l === sel}
              aria-label={t('Рівень {level}', { level: l })}
              onClick={() => {
                setSel(l);
                setAll(false);
              }}
            >
              <span style={{ width: 22 + i * 3.5, height: 22 + i * 3.5 }}>
                <Planet level={l} id={`sdt${l}`} />
              </span>
              {l}
            </button>
          ))}
        </div>
      </div>
      <ul key={sel}>
        {(all ? list : list.slice(0, SHORT)).map((x, i) => (
          <li key={x.point} style={{ animationDelay: `${Math.min(i, 10) * 0.04}s` }}>
            <i aria-hidden="true" className={`is-${x.state}`} />
            <span className="sd-topic">
              <span className="sd-pl">{x.pl}</span>
              <span className="sd-muted">{x.uk}</span>
            </span>
            <span className="sd-muted sd-state">{label[x.state]}</span>
          </li>
        ))}
      </ul>
      {list.length > SHORT && !all && (
        <button type="button" className="sd-more" onClick={() => setAll(true)}>
          {t('Усі теми: {n}', { n: list.length })}
        </button>
      )}
    </section>
  );
}
