'use client';

import { useEffect } from 'react';

/**
 * Домашка — одна прокрутка без сторінок. Щоб викладач у «Дивитися» міг іти за учнем,
 * повідомляємо маячку (LiveBeacon), який розділ домашки зараз на екрані — тією ж подією,
 * що й блокнот лекції (`ww:lesson-page`); у викладача кожен розділ домашки — окрема сторінка.
 */
export function HwPageBeacon() {
  useEffect(() => {
    const secs = Array.from(document.querySelectorAll<HTMLElement>('[data-hw-idx]'));
    if (!secs.length) return;
    let last = -1;
    const pick = () => {
      // розділ, що перетинає верхню третину екрана; інакше — останній, верх якого вже вище за неї
      const line = window.innerHeight / 3;
      let n = 0;
      for (const s of secs) if (s.getBoundingClientRect().top <= line) n = Number(s.dataset.hwIdx) || 0;
      if (n !== last) {
        last = n;
        window.dispatchEvent(new CustomEvent('ww:lesson-page', { detail: n }));
      }
    };
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(pick);
    };
    pick();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
    };
  }, []);
  return null;
}
