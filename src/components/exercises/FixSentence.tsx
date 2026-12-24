'use client';

import { Fragment, useState, type KeyboardEvent } from 'react';
import { changedWords, type FixEdits, type FixToken } from '@/lib/fix-sentence';

/**
 * «Popraw zdanie»: every word is a button; a click turns it into a small field.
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
      className="nb-q nb-fix"
      role="group"
      aria-label="Kliknij błędne słowo i popraw je"
      data-k={k}
      tabIndex={-1}
      onFocus={(e) => {
        // «next item» focuses the sentence itself → pass the focus on to its first word
        if (e.target === e.currentTarget) e.currentTarget.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
      }}
    >
      {tokens.map((t, i) => {
        if (!t.core) return <Fragment key={i}>{t.pre} </Fragment>;
        const typed = edits[i];
        const value = typed ?? t.core;
        const removed = typed !== undefined && !typed.trim();
        const post = typed !== undefined && /[.,!?;:…]$/.test(typed.trim()) ? '' : t.post;
        return (
          <Fragment key={i}>
            <span className="nb-fix-unit">
              {t.pre}
              {active === i ? (
                <input
                  className="nb-blank nb-gap nb-fix-input"
                  style={{ width: `${Math.max(value.length, 3) + 2}ch` }}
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
              ) : (
                <button
                  type="button"
                  className={`nb-fix-word${typed !== undefined ? ' edited' : ''}${removed ? ' removed' : ''}${
                    wrong && typed !== undefined ? ' no' : ''
                  }`}
                  aria-label={removed ? `${t.core} (usunięte)` : undefined}
                  onClick={() => setActive(i)}
                >
                  {removed ? t.core : value.trim()}
                </button>
              )}
              {post}
            </span>{' '}
          </Fragment>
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
