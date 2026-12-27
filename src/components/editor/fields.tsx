'use client';

import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { ArrowDown, ArrowUp, Copy, Trash2 } from 'lucide-react';
import { useT } from '@/i18n/client';

/** Поле, що росте разом із текстом */
export function Grow({ value, onChange, className = 'ww-input', oneLine, inputRef, ...rest }: { value: string; onChange: (v: string) => void; oneLine?: boolean; inputRef?: (el: HTMLTextAreaElement | null) => void } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  };
  useLayoutEffect(fit, [value]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== w) {
        w = el.clientWidth;
        fit();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <textarea
      {...rest}
      ref={(el) => {
        (ref as { current: HTMLTextAreaElement | null }).current = el;
        inputRef?.(el);
      }}
      rows={1}
      className={`le-grow ${className}`}
      value={value}
      spellCheck={false}
      onChange={(e) => onChange(oneLine ? e.target.value.replace(/\n/g, ' ') : e.target.value)}
      onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
        if (oneLine && e.key === 'Enter') e.preventDefault();
        rest.onKeyDown?.(e);
      }}
    />
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="ww-field">
      <span>{label}</span>
      {children}
      {hint && <small className="le-note">{hint}</small>}
    </label>
  );
}

/** Вгору / вниз / копія / видалити — для пункту вправи й картки */
export function RowTools({ i, n, onMove, onCopy, onDelete, children }: { i: number; n: number; onMove: (to: number) => void; onCopy?: () => void; onDelete: () => void; children?: ReactNode }) {
  const t = useT();
  return (
    <div className="le-row-tools">
      {children}
      <button type="button" className="le-icon-btn" disabled={i === 0} onClick={() => onMove(i - 1)} aria-label={t('Вище')} title={t('Вище')}>
        <ArrowUp size={16} aria-hidden />
      </button>
      <button type="button" className="le-icon-btn" disabled={i === n - 1} onClick={() => onMove(i + 1)} aria-label={t('Нижче')} title={t('Нижче')}>
        <ArrowDown size={16} aria-hidden />
      </button>
      {onCopy && (
        <button type="button" className="le-icon-btn" onClick={onCopy} aria-label={t('Копія')} title={t('Копія')}>
          <Copy size={15} aria-hidden />
        </button>
      )}
      <button type="button" className="le-icon-btn is-danger" onClick={onDelete} aria-label={t('Видалити')} title={t('Видалити')}>
        <Trash2 size={16} aria-hidden />
      </button>
    </div>
  );
}

export const moved = <T,>(xs: T[], from: number, to: number) => {
  const a = [...xs];
  a.splice(to, 0, ...a.splice(from, 1));
  return a;
};
export const put = <T,>(xs: T[], i: number, x: T) => xs.map((y, k) => (k === i ? x : y));
export const without = <T,>(xs: T[], i: number) => xs.filter((_, k) => k !== i);
