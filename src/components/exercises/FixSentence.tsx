'use client';

import { Fragment, useState, type KeyboardEvent } from 'react';
import { changedWords, type FixEdits, type FixToken } from '@/lib/fix-sentence';

/**
 * «Popraw zdanie»: every word is a separate tile; a click turns the tile into a field in place.
 * Several words may be typed in one field; an emptied field removes the word; Esc brings the word back.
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
        return (
          active === i ? (
            <span key={i} className={`nb-chip nb-fix-tile active${wrong && typed !== undefined ? ' no' : ''}`}>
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
                      setActive(null);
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
              key={i}
              type="button"
              className={`nb-chip nb-fix-tile${typed !== undefined ? (wrong ? ' no' : ' sel') : ''}${removed ? ' removed' : ''}`}
              aria-label={removed ? `${t.core} (usunięte)` : undefined}
              onClick={() => setActive(i)}
            >
              {t.pre}
              {removed ? t.core : value.trim()}
              {post}
            </button>
          )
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
