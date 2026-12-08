'use client';

import { useState } from 'react';
import { EmbedFrame } from '@/components/lesson/EmbedFrame';
import { useT } from '@/i18n/client';

/**
 * Вправа в довіднику: вікно вантажиться лише після кліку — у темі буває 20+ вправ,
 * і всі iframe одразу важили б більше, ніж уся сторінка.
 */
export function LazyExercise({
  src,
  kind,
  lesson,
  titles,
  open: initial = false,
}: {
  src: string;
  kind: 'grammar' | 'exam';
  lesson: string;
  titles: string[];
  open?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(initial);
  return (
    <details className="ww-gr-ex" open={initial} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <span className="ww-gr-ex-lesson">{lesson}</span>
        <span className="ww-gr-ex-titles">{titles.filter(Boolean).join(' · ')}</span>
        <span className="ww-gr-ex-count">{t('{n} завд.', { n: titles.length })}</span>
      </summary>
      {open && <EmbedFrame src={src} title={titles.filter(Boolean).join(' · ') || lesson} kind={kind} />}
    </details>
  );
}
