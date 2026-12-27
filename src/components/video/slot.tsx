'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

/**
 * Місце для віконець відео в лекції: на ПК — над списком сторінок збоку, на вужчому екрані — смужкою
 * над аркушем. Саме відео живе в шапці сайту (не обривається при гортанні) і лише показується тут.
 */
export type SlotPlace = 'rail' | 'strip';
type Slot = { el: HTMLElement; place: SlotPlace };

let slots: Slot[] = [];
const subs = new Set<() => void>();
const changed = () => subs.forEach((f) => f());

const WIDE = '(min-width: 1240px)';

export function LessonVideoSlot({ place }: { place: SlotPlace }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    slots = [...slots, { el, place }];
    changed();
    return () => {
      slots = slots.filter((s) => s.el !== el);
      changed();
    };
  }, [place]);
  return <div ref={ref} className={`ww-video-slot is-${place}`} />;
}

function subscribe(fn: () => void) {
  const mq = window.matchMedia(WIDE);
  subs.add(fn);
  mq.addEventListener('change', fn);
  return () => {
    subs.delete(fn);
    mq.removeEventListener('change', fn);
  };
}

/** слот, видимий зараз; null — на сторінці немає лекції */
export function useVideoSlot(): Slot | null {
  return useSyncExternalStore(
    subscribe,
    () => {
      const want: SlotPlace = window.matchMedia(WIDE).matches ? 'rail' : 'strip';
      return slots.filter((s) => s.place === want).at(-1) ?? null;
    },
    () => null
  );
}

/**
 * Чи видно місце в лекції. Поки на екрані обкладинка, аркуш ще нижче — тоді віконця стоять у кутку,
 * щоб обох було видно одразу. Різні пороги туди й назад — щоб на межі не стрибало.
 */
export function useSlotInView(slot: Slot | null): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const host = slot?.el.parentElement; // порожній слот схований, міряємо колонку навколо
    if (!host) return setInView(false);
    let raf = 0;
    const measure = () => {
      raf = 0;
      const { top, bottom } = host.getBoundingClientRect();
      const h = window.innerHeight;
      setInView((was) => bottom > 0 && top < h * (was ? 0.5 : 0.4));
    };
    const later = () => {
      raf ||= requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', later, { passive: true });
    window.addEventListener('resize', later);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', later);
      window.removeEventListener('resize', later);
    };
  }, [slot]);
  return inView;
}

export function useTopLevel(): boolean {
  return useSyncExternalStore(
    () => () => undefined,
    () => {
      try {
        return window.self === window.top;
      } catch {
        return false; // чужий iframe
      }
    },
    () => false
  );
}
