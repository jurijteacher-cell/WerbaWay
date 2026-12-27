'use client';

import { Fragment, useState, type KeyboardEvent } from 'react';
import { useDrag } from './useDrag';
import { changedWords, type FixEdits, type FixToken } from '@/lib/fix-sentence';

/**
 * «Popraw zdanie»: every word is a separate tile; a click turns the tile into a field in place.
 * Several words may be typed in one field. Every tile has one round button on its corner: red × removes the word,
 * and once the word is removed or changed the same button (green ↩) brings it back. «+» between the tiles adds a word. Esc does the same as ↩.
 */
export function FixSentence({
  k,
  tokens,
  edits,
  wrong,
  label,
  note,
  insert,
  onEdit,
  onEnter,
  onFocusChange,
}: {
  k: string;
  tokens: FixToken[];
  edits: FixEdits;
  wrong: boolean;
  label: string;
  /** «(nowy)»: the word to use, shown next to the sentence */
  note?: string;
  /** the same word when it has to be put into the sentence: a tile like the others */
  insert?: string | null;
  onEdit: (id: string, value: string | null) => void;
  onEnter: (e: KeyboardEvent<HTMLElement>) => void;
  onFocusChange: (focused: boolean) => void;
}) {
  // token index, or «+i» for a word being added before token i
  const [active, setActive] = useState<string | null>(null);
  // the new word is picked up: the places between the words light up
  const [armed, setArmed] = useState(false);
  const inserted = Boolean(insert) && Object.entries(edits).some(([id, v]) => id.startsWith('+') && Boolean(v.trim()));
  /** the word goes in as it stands in the brackets; the field opens so that the student changes its form */
  const put = (i: number) => {
    if (!insert) return;
    const id = `+${i}`;
    onEdit(id, insert);
    setArmed(false);
    setActive(id);
  };
  const drag = useDrag((_, target, side) => {
    const [kind, n] = [target[0], Number(target.slice(1))];
    put(kind === '+' || side === 'before' ? n : n + 1);
  });
  const close = () => {
    setActive(null);
    onFocusChange(false);
  };

  const field = (id: string, value: string, label: string, onChange: (v: string) => void) => (
    /* the hidden twin text sizes the field, so the tile keeps its size when it opens */
    <span className="nb-fix-size" data-value={value || label}>
      <input
        className="nb-fix-input"
        size={1}
        value={value}
        autoFocus
        aria-label={label ? `Popraw słowo: ${label}` : 'Nowe słowo'}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="done"
        onFocus={(e) => {
          // a new word usually needs only another ending → the cursor waits at the end
          if (id.startsWith('+')) e.currentTarget.setSelectionRange(value.length, value.length);
          else e.currentTarget.select();
          onFocusChange(true);
        }}
        onBlur={() => {
          setActive((x) => (x === id ? null : x));
          onFocusChange(false);
        }}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onEdit(id, null);
            close();
            return;
          }
          onEnter(e);
        }}
      />
    </span>
  );

  const tool = (id: string, label: string, back: boolean, next: string | null) => (
    <button
      type="button"
      className={`nb-fix-tool${back ? ' back' : ''}`}
      aria-label={label}
      title={back ? 'Przywróć' : 'Usuń'}
      // the open field must not collapse and move the button under the cursor
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        onEdit(id, next);
        if (active === id) close();
      }}
    >
      <Glyph d={back ? 'M6 3 2.5 6.5 6 10M2.5 6.5H10a3.5 3.5 0 0 1 0 7H7' : 'M4 4l8 8M12 4l-8 8'} />
    </button>
  );

  /** The place between two words: «+», or the word the student has added there. */
  const slot = (i: number) => {
    const id = `+${i}`;
    const word = edits[id] ?? '';
    const open = active === id;
    if (!open && !word.trim()) {
      return (
        <button type="button" className={`nb-fix-add${armed ? ' armed' : ''}`}
          data-drop={id}
          aria-label="Dodaj słowo tutaj"
          title="Dodaj słowo"
          onClick={() => (insert && !inserted ? put(i) : setActive(id))}
        >
          <Glyph d="M8 3.5v9M3.5 8h9" />
        </button>
      );
    }
    return (
      <span className={`nb-chip nb-fix-tile added${wrong ? ' no' : ' sel'}${open ? ' active' : ''}`}>
        {open ? (
          <span className="nb-fix-word">{field(id, word, '', (v) => onEdit(id, v || null))}</span>
        ) : (
          <button type="button" className="nb-fix-word" onClick={() => setActive(id)}>
            {word.trim()}
          </button>
        )}
        {tool(id, `Usuń słowo: ${word.trim() || 'nowe'}`, false, null)}
      </span>
    );
  };

  return (
    <div className="nb-q nb-fix nb-fix-tiles" role="group" aria-label={label} data-k={k} data-drag-scope tabIndex={-1}>
      {tokens.map((t, i) => {
        if (!t.core) {
          return (
            <Fragment key={i}>
              {slot(i)}
              <span>{t.pre}</span>
            </Fragment>
          );
        }
        const id = String(i);
        const typed = edits[id];
        const value = typed ?? t.core;
        const changed = typed !== undefined;
        const removed = changed && !typed.trim();
        const post = changed && /[.,!?;:…]$/.test(typed.trim()) ? '' : t.post;
        const open = active === id;
        const state = `${changed ? (wrong ? ' no' : ' sel') : ''}${removed && !open ? ' removed' : ''}${open ? ' active' : ''}`;
        return (
          <Fragment key={i}>
            {slot(i)}
            <span className={`nb-chip nb-fix-tile${state}`} data-drop={insert ? `w${i}` : undefined}>
              {open ? (
                <span className="nb-fix-word">
                  {t.pre}
                  {field(id, value, t.core, (v) => onEdit(id, v === t.core ? null : v))}
                  {post}
                </span>
              ) : (
                <button
                  type="button"
                  className="nb-fix-word"
                  aria-label={removed ? `${t.core} (usunięte)` : undefined}
                  onClick={() => setActive(id)}
                >
                  {t.pre}
                  {removed ? t.core : value.trim()}
                  {post}
                </button>
              )}
              {tool(id, changed ? `Przywróć słowo: ${t.core}` : `Usuń słowo: ${t.core}`, changed, changed ? null : '')}
            </span>
          </Fragment>
        );
      })}
      {slot(tokens.length)}
      {insert ? (
        <button
          type="button"
          className={`nb-chip nb-fix-src${inserted ? ' used' : ''}${armed ? ' active' : ''}`}
          disabled={inserted}
          aria-pressed={armed}
          title="Wstaw to słowo"
          {...drag('new', !inserted)}
          onClick={() => setArmed((a) => !a)}
        >
          {insert}
        </button>
      ) : note ? (
        <span className="nb-chip nb-fix-cue">{note.replace(/^\(|\)$/g, '')}</span>
      ) : null}
    </div>
  );
}

const Glyph = ({ d }: { d: string }) => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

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
