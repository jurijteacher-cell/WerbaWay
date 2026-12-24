'use client';

import { Fragment, useState, type KeyboardEvent } from 'react';
import { changedWords, type FixEdits, type FixToken } from '@/lib/fix-sentence';

/**
 * «Popraw zdanie»: every word is a separate tile; a click turns the tile into a field in place.
 * Several words may be typed in one field. Every tile has one small button: × removes the word,
 * and once the word is removed or changed the same button (↩) brings it back. Esc does the same as ↩.
 */
export function FixSentence({
  k,
  tokens,
  edits,
  wrong,
  onEdit,
  onEnter,
  onFocusChange,
}: {
  k: string;
  tokens: FixToken[];
  edits: FixEdits;
  wrong: boolean;
  onEdit: (i: number, value: string | null) => void;
  onEnter: (e: KeyboardEvent<HTMLElement>) => void;
  onFocusChange: (focused: boolean) => void;
}) {
  const [active, setActive] = useState<number | null>(null);
  const close = () => {
    setActive(null);
    onFocusChange(false);
  };

  return (
    <div
      className="nb-q nb-fix nb-fix-tiles"
      role="group"
      aria-label="Kliknij błędne słowo i popraw je"
      data-k={k}
      tabIndex={-1}
    >
      {tokens.map((t, i) => {
        if (!t.core) return <span key={i}>{t.pre}</span>;
        const typed = edits[i];
        const value = typed ?? t.core;
        const removed = typed !== undefined && !typed.trim();
        const post = typed !== undefined && /[.,!?;:…]$/.test(typed.trim()) ? '' : t.post;
        const changed = typed !== undefined;
        const open = active === i;
        const state = `${changed ? (wrong ? ' no' : ' sel') : ''}${removed && !open ? ' removed' : ''}${open ? ' active' : ''}`;
        return (
          <span key={i} className={`nb-chip nb-fix-tile${state}`}>
            {open ? (
              <span className="nb-fix-word">
                {t.pre}
                {/* the hidden twin text sizes the field, so the tile keeps its size when it opens */}
                <span className="nb-fix-size" data-value={value || t.core}>
                  <input
                    className="nb-fix-input"
                    size={1}
                    value={value}
                    autoFocus
                    aria-label={`Popraw słowo: ${t.core}`}
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    enterKeyHint="done"
                    onFocus={(e) => {
                      e.currentTarget.select();
                      onFocusChange(true);
                    }}
                    onBlur={() => {
                      setActive((a) => (a === i ? null : a));
                      onFocusChange(false);
                    }}
                    onChange={(e) => onEdit(i, e.target.value === t.core ? null : e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        onEdit(i, null);
                        close();
                        return;
                      }
                      onEnter(e);
                    }}
                  />
                </span>
                {post}
              </span>
            ) : (
              <button
                type="button"
                className="nb-fix-word"
                aria-label={removed ? `${t.core} (usunięte)` : undefined}
                onClick={() => setActive(i)}
              >
                {t.pre}
                {removed ? t.core : value.trim()}
                {post}
              </button>
            )}
            <button
              type="button"
              className="nb-fix-tool"
              aria-label={changed ? `Przywróć słowo: ${t.core}` : `Usuń słowo: ${t.core}`}
              title={changed ? 'Przywróć' : 'Usuń'}
              // the open field must not collapse and move the button under the cursor
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onEdit(i, changed ? null : '');
                if (open) close();
              }}
            >
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={changed ? 'M6 3 2.5 6.5 6 10M2.5 6.5H10a3.5 3.5 0 0 1 0 7H7' : 'M4 4l8 8M12 4l-8 8'} />
              </svg>
            </button>
          </span>
        );
      })}
    </div>
  );
}

/** A closed item: the right sentence with the corrected words marked. */
export function FixedSentence({ k, from, text }: { k: string; from: string; text: string }) {
  return (
    <p className="nb-q nb-fix ok" data-k={k}>
      {changedWords(from, text).map(({ word, changed }, i) => (
        <Fragment key={i}>{changed ? <mark className="nb-fix-mark">{word}</mark> : word} </Fragment>
      ))}
    </p>
  );
}
