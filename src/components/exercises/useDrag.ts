'use client';

import { useCallback, useEffect, useRef, type PointerEvent } from 'react';

/**
 * Drag a tile with a mouse or a finger. A plain tap stays a click, so every exercise also works without dragging.
 * Targets are elements with `data-drop="…"` inside the closest `[data-drag-scope]`.
 * Touch: hold for a moment, then move (a quick swipe still scrolls the page).
 */
export function useDrag(onDrop: (id: string, target: string, side: 'before' | 'after') => void) {
  const cb = useRef(onDrop);
  cb.current = onDrop;
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  return useCallback((id: string, enabled = true) => {
    if (!enabled) return {};
    return {
      'data-drag': '',
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0 || !e.isPrimary) return;
        stop.current?.();
        const el = e.currentTarget;
        const scope = el.closest<HTMLElement>('[data-drag-scope]');
        if (!scope) return;
        const touch = e.pointerType !== 'mouse';
        const x0 = e.clientX;
        const y0 = e.clientY;
        const pid = e.pointerId;
        let ghost: HTMLElement | null = null;
        let over: HTMLElement | null = null;
        let side: 'before' | 'after' = 'after';
        let base = { x: 0, y: 0 };

        const mark = (next: HTMLElement | null) => {
          if (over && over !== next) {
            over.classList.remove('nb-drop-on');
            over.removeAttribute('data-side');
          }
          over = next;
          if (over) {
            over.classList.add('nb-drop-on');
            over.setAttribute('data-side', side);
          }
        };
        const begin = () => {
          const r = el.getBoundingClientRect();
          ghost = el.cloneNode(true) as HTMLElement;
          ghost.classList.add('nb-drag-ghost');
          ghost.setAttribute('aria-hidden', 'true');
          ghost.style.width = `${r.width}px`;
          (el.closest('.nb-wrap') ?? document.body).appendChild(ghost);
          const g = ghost.getBoundingClientRect();
          // a transformed ancestor would shift a fixed element → measure and correct
          base = { x: r.left - g.left, y: r.top - g.top };
          el.classList.add('nb-dragging');
          try {
            el.setPointerCapture(pid);
          } catch {
            /* the pointer is already gone */
          }
        };
        const move = (ev: globalThis.PointerEvent) => {
          if (ev.pointerId !== pid) return;
          const dx = ev.clientX - x0;
          const dy = ev.clientY - y0;
          if (!ghost) {
            if (Math.hypot(dx, dy) < 6) return;
            if (touch) return end(); // moved before the hold: it is a scroll
            begin();
          }
          ghost!.style.transform = `translate(${base.x + dx}px, ${base.y + dy}px) rotate(-2deg)`;
          const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-drop]') ?? null;
          const ok = hit && scope.contains(hit) && hit !== el ? hit : null;
          if (ok) {
            const b = ok.getBoundingClientRect();
            side = ev.clientX < b.left + b.width / 2 ? 'before' : 'after';
          }
          mark(ok);
        };
        const up = (ev: globalThis.PointerEvent) => {
          if (ev.pointerId !== pid) return;
          const target = over?.dataset.drop;
          const dragged = Boolean(ghost);
          const at = side;
          end();
          if (!dragged) return;
          // the click that follows a drag must not count as a tap
          const swallow = (c: Event) => {
            c.stopPropagation();
            c.preventDefault();
          };
          window.addEventListener('click', swallow, { capture: true, once: true });
          window.setTimeout(() => window.removeEventListener('click', swallow, true), 0);
          if (target !== undefined) cb.current(id, target, at);
        };
        const hold = (ev: TouchEvent) => {
          if (ghost && ev.cancelable) ev.preventDefault();
        };
        const menu = (ev: Event) => ev.preventDefault();
        const timer = touch ? window.setTimeout(begin, 170) : 0;
        const end = () => {
          window.clearTimeout(timer);
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', end);
          el.removeEventListener('touchmove', hold);
          el.removeEventListener('contextmenu', menu);
          mark(null);
          ghost?.remove();
          ghost = null;
          el.classList.remove('nb-dragging');
          stop.current = null;
        };
        stop.current = end;
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', end);
        if (touch) {
          el.addEventListener('touchmove', hold, { passive: false });
          el.addEventListener('contextmenu', menu);
        }
      },
    };
  }, []);
}
