'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

/**
 * The options of one gap, right under the word that was clicked (Yura, 24.12.2026).
 * Goes directly after the gap button; the closest positioned ancestor `.nb-gap-host` is the frame.
 * The line under the gap moves down by the height of the menu, so no text is covered.
 */
export function GapMenu({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const pop = ref.current;
    const gap = pop?.previousElementSibling as HTMLElement | null;
    const host = pop?.closest<HTMLElement>('.nb-gap-host');
    if (!pop || !gap || !host) return;
    const place = () => {
      gap.style.marginBottom = `${pop.offsetHeight + 14}px`;
      const h = host.getBoundingClientRect();
      const g = gap.getBoundingClientRect();
      const mid = g.left - h.left + g.width / 2;
      const left = Math.max(0, Math.min(mid - pop.offsetWidth / 2, h.width - pop.offsetWidth));
      pop.style.left = `${left}px`;
      pop.style.top = `${g.bottom - h.top + 9}px`;
      pop.style.setProperty('--tip', `${Math.max(14, Math.min(mid - left, pop.offsetWidth - 14))}px`);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(pop);
    ro.observe(host);
    ro.observe(gap);
    return () => {
      ro.disconnect();
      gap.style.marginBottom = '';
    };
  }, []);
  return (
    <span className="nb-gap-menu" ref={ref} role="group" aria-label={label}>
      {children}
    </span>
  );
}
