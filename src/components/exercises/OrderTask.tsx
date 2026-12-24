'use client';

import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { Feedback } from './nb-ui';
import { useDrag } from './useDrag';

type Props = {
  /** correct order */
  ids: string[];
  /** the order in which the student sees the sentences */
  mixed: string[];
  text: (id: string) => string;
  placed: (id: string) => boolean;
  missed: (id: string) => boolean;
  /** wrong tries for the number `pos` (0-based) */
  fails: (pos: number) => number;
  maxTries: number;
  /** put the number `pos` on the sentence `id`; true — it belongs there */
  onTry: (pos: number, id: string) => boolean;
};

/**
 * «Co było najpierw?» — numbers stand in a row, every sentence has a nest for its number (Yura, 24.12.2026).
 * Two ways: click the sentences in order (the next number flies in by itself) or drag / tap any number.
 */
export function OrderTask({ ids, mixed, text, placed, missed, fails, maxTries, onTry }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [last, setLast] = useState<number | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const open = ids.map((_, i) => i).filter((i) => !placed(ids[i]));
  const next = sel !== null && open.includes(sel) ? sel : open[0];
  const done = !open.length;
  const missedN = ids.filter(missed).length;

  /** the number moves from the row into the nest */
  const fly = (pos: number, id: string) => {
    const box = root.current;
    const from = box?.querySelector<HTMLElement>(`[data-num="${pos}"]`);
    const to = box?.querySelector<HTMLElement>(`[data-nest="${CSS.escape(id)}"]`);
    if (!from || !to || !to.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    to.animate(
      [
        { transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(1.15)`, zIndex: 5 },
        { transform: 'none', zIndex: 5 },
      ],
      { duration: 380, easing: 'cubic-bezier(.2,.8,.3,1)' }
    );
  };

  const attempt = (pos: number, id: string, dragged = false) => {
    if (placed(id) || pos === undefined) return;
    setLast(pos);
    if (onTry(pos, id)) {
      setSel(null);
      setFlash(null);
      if (!dragged) fly(pos, id);
      return;
    }
    setFlash(id);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFlash(null), 900);
  };
  const drag = useDrag((n, id) => attempt(Number(n), id, true));

  const showFail = last !== null && open.includes(last) && fails(last) > 0;
  const left = last === null ? maxTries : maxTries - fails(last);

  return (
    <div data-drag-scope ref={root}>
      {!done ? (
        <div className="nb-nums" role="group" aria-label="Numery">
          {ids.map((id, i) => {
            const used = placed(id);
            return (
              <button
                key={i}
                type="button"
                className={`nb-num${used ? ' used' : ''}${i === next ? ' next' : ''}`}
                data-num={i}
                disabled={used}
                aria-pressed={i === next}
                aria-label={`Numer ${i + 1}`}
                {...drag(String(i), !used)}
                onClick={() => setSel(i)}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="nb-order-cards">
        {(done ? ids : mixed).map((id) => {
          const pos = ids.indexOf(id);
          const on = placed(id);
          const miss = missed(id);
          return (
            <button
              key={id}
              type="button"
              className={`nb-order-card${on ? (miss ? ' miss' : ' ok') : ''}${flash === id ? ' no' : ''}`}
              data-role="option"
              data-item-id={id}
              data-state={on ? 'correct' : 'pending'}
              data-drop={on ? undefined : id}
              disabled={on}
              onClick={() => attempt(next, id)}
            >
              <span className="nb-nest" data-nest={id}>
                {on ? pos + 1 : ''}
              </span>
              <span className="nb-order-text">{text(id)}</span>
              {on && !miss ? <Check className="nb-order-ok" strokeWidth={3} aria-label="dobrze" /> : null}
            </button>
          );
        })}
      </div>
      {showFail ? (
        <Feedback kind="no">
          To nie jest numer {last! + 1}. {left === 1 ? 'Ostatnia próba.' : `Zostały ${left} próby.`}
        </Feedback>
      ) : null}
      {done ? (
        <Feedback kind={missedN ? 'info' : 'ok'}>
          {missedN
            ? `Kolejność ułożona. ${missedN === 1 ? 'Jeden punkt pokazaliśmy' : `Pokazane punkty: ${missedN}`} za ciebie (szare) — nie liczą się do wyniku.`
            : 'Brawo! Cała kolejność poprawna.'}
        </Feedback>
      ) : null}
    </div>
  );
}
