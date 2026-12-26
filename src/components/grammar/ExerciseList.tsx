'use client';

import { useState } from 'react';
import { EmbedFrame } from '@/components/lesson/EmbedFrame';
import { stripExNum } from '@/lib/exnum';

type Item = { src: string; kind: 'grammar' | 'exam'; lesson: string; title: string };

/**
 * Вправи в довіднику: рядок — одна вправа, відкрита завжди лише одна (сусідні можуть ділити
 * спільний збережений стан). Вправа вантажиться після кліку — у темі їх буває 20+.
 */
export function ExerciseList({ items }: { items: Item[] }) {
  const [open, setOpen] = useState(0);
  return (
    <>
      {items.map((e, i) => (
        <details key={e.src} className="ww-gr-ex" open={open === i}>
          <summary
            onClick={(ev) => {
              ev.preventDefault();
              setOpen((o) => (o === i ? -1 : i));
            }}
          >
            <span className="ww-gr-ex-lesson">{stripExNum(e.title) || e.lesson}</span>
            <span className="ww-gr-ex-titles">{e.lesson}</span>
          </summary>
          {open === i && <EmbedFrame src={e.src} title={stripExNum(e.title) || e.lesson} kind={e.kind} />}
        </details>
      ))}
    </>
  );
}
