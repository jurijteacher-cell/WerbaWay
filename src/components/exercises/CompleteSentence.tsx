'use client';

import { useRef, type KeyboardEvent } from 'react';
import type { FixEdits, GapPart } from '@/lib/fix-sentence';
import { gapWidth } from './nb-ui';

/**
 * «Dokończ zdanie»: the new sentence is already on the line, only the new words are gaps
 * (instead of an empty field under the task; Yura, 24.12.2026).
 */
export function CompleteSentence({
  k,
  parts,
  values,
  state,
  onChange,
  onEnter,
  onFocusChange,
}: {
  k: string;
  parts: GapPart[];
  values: FixEdits;
  state: '' | ' no';
  onChange: (gap: string, value: string) => void;
  onEnter: (e: KeyboardEvent<HTMLElement>) => void;
  onFocusChange: (focused: boolean) => void;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const first = parts.findIndex((p) => 'gap' in p);
  return (
    <p className="nb-q nb-complete" ref={ref}>
      {parts.map((p, i) => {
        // punctuation sticks to the word before it, an opening quote to the word after it
        const space = i > 0 && !('text' in p && /^[.,!?…:;”)]/.test(p.text)) && !(('text' in parts[i - 1]) && /[„(]$/.test((parts[i - 1] as { text: string }).text)) ? ' ' : '';
        if ('text' in p) return <span key={i}>{space + p.text}</span>;
        const v = values[p.gap] ?? '';
        return (
          <span key={i}>
            {space}
            <input
              className={`nb-blank nb-gap${state}`}
              style={{ width: `max(${gapWidth(p.answer)}, ${v.length + 3}ch)` }}
              value={v}
              aria-label="Brakujące słowa"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              data-k={i === first ? k : undefined}
              enterKeyHint="next"
              onFocus={() => onFocusChange(true)}
              onBlur={() => onFocusChange(false)}
              onChange={(e) => onChange(p.gap, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  const empty = Array.from(ref.current?.querySelectorAll('input') ?? []).find((x) => !x.value.trim());
                  if (empty && e.currentTarget.value.trim()) {
                    e.preventDefault();
                    empty.focus();
                    return;
                  }
                }
                onEnter(e);
              }}
            />
          </span>
        );
      })}
    </p>
  );
}
