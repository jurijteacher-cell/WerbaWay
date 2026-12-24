'use client';

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, Pencil } from 'lucide-react';
import type { GrammarPyramidExercise, GrammarPyramidItem } from '@/content/queue-types';
import { answersMatch, stripDiacritics } from '@/lib/answer-match';
import { trackAttempt } from '@/lib/embed-tracker';
import { clearProgress, hasAny, loadProgress, saveProgress, useLiveTick } from '@/lib/embed-progress';
import {
  alignPunctuation,
  completeSentence,
  canEditByWord,
  canFixByWord,
  editInstruction,
  fixInstruction,
  fixTokens,
  isEditBlock,
  joinGaps,
  onlyPunctuationDiffers,
  trainsCommas,
  wordToInsert,
  isFixText,
  joinFix,
  splitNote,
  type FixEdits,
} from '@/lib/fix-sentence';
import { CompleteSentence } from './CompleteSentence';
import { FixSentence, FixedSentence } from './FixSentence';
import { GapMenu } from './GapMenu';
import { OrderTask } from './OrderTask';
import { SentenceBuilding } from './SentenceBuilding';
import { SendToTeacher } from './SendToTeacher';
import {
  AlsoCorrect,
  Feedback,
  Key,
  LevelDone,
  PeekButton,
  PolishKeys,
  Progress,
  TaskTip,
  gapWidth,
  otherAnswers,
  splitGap,
  type TipKind,
  ResetControl,
  RestoredNote,
  TfLabel,
} from './nb-ui';

/**
 * Grammar / homework «pyramid»: levels as tabs, items as cards.
 * Embed-only (light notebook theme): nb-* classes / --nb-* vars only. STYLE_NOTEBOOK.md «UI v2».
 */
type Props = {
  data: GrammarPyramidExercise;
  /** Optional filter by original block_id stored on level.block_id, or by 1-based level index ids like g1 */
  blockIds?: string[];
  /** Embedded inside another exercise (grammar board card): no header, no tabs, no «level done» banner. */
  bare?: boolean;
  /** Keep legacy result ids (grammar board) — defaults to `${block_id}:${item.id}`. */
  track?: { blockId: string; itemId: (item: GrammarPyramidItem) => string };
};

type Level = GrammarPyramidExercise['levels'][number];

function shuffle<T>(arr: T[], seed: string): T[] {
  const a = [...arr];
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  for (let i = a.length - 1; i > 0; i--) {
    h = (h * 1664525 + 1013904223) >>> 0;
    const j = h % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const bareName = (name: string) => name.replace(/^\d+[\.\)]\s*/, '');
/** розділ уроку за id блока: t1 — до тексту, s1 — словник, el1 — elementy języka; інакше null */
const eyebrowOf = (l: Level): string | null => {
  const id = (l as { block_id?: string }).block_id ?? '';
  if (/^t\d/.test(id)) return 'czytanie';
  if (/^s\d/.test(id)) return 'słownictwo';
  if (/^el\d/.test(id)) return 'elementy języka';
  return null;
};
const hasKey = (l: Level, item: GrammarPyramidItem) =>
  l.task_type === 'open-answer' || l.task_type === 'text-transform'
    ? Boolean(item.answer_hint ?? item.answer)
    : true;

/** «W każdym zdaniu jest błąd…»: click the wrong word and correct only it (Yura, 24.12.2026) */
const isFixLevel = (l: Level) =>
  (l.task_type === 'text-transform' || l.task_type === 'open-answer') &&
  isFixText(l.instruction, l.name) &&
  l.items.some((it) => isFixItem(it));
/** the other «write the sentence» items: the ready part is printed, the student fills the gaps */
const gapsOf = (l: Level, it: GrammarPyramidItem) =>
  l.task_type === 'text-transform' || l.task_type === 'open-answer'
    ? completeSentence(it.prompt ?? '', String(it.answer_hint ?? it.answer ?? ''), trainsCommas(l))
    : null;
/** «Dodaj słowo z nawiasu», «zmień osobę»…: the sentence is given, the student changes only what is needed */
const isEditLevel = (l: Level) =>
  (l.task_type === 'text-transform' || l.task_type === 'open-answer') &&
  !isFixText(l.instruction, l.name) &&
  isEditBlock(l);
const isFixItem = (it: GrammarPyramidItem) => {
  const expected = String(it.answer_hint ?? it.answer ?? '');
  if (!expected || !it.prompt) return false;
  return canFixByWord(splitNote(it.prompt, expected).sentence, expected);
};

function tipFor(l: Level): TipKind {
  if (isFixLevel(l)) return 'fix';
  if (isEditLevel(l)) return 'edit';
  if (l.items.some((it) => gapsOf(l, it))) return trainsCommas(l) ? 'complete-commas' : 'complete';
  switch (l.task_type) {
    case 'matching':
      return 'match';
    case 'sentence-building':
      return 'build';
    case 'true-false':
      return 'true-false';
    case 'fill-in-blank':
      return l.items.some((it) => it.options?.length) ? 'pick' : 'type';
    case 'cloze-text':
      return l.items.every((it) => it.options?.length) ? 'pick' : 'type';
    case 'ordering':
      return 'order';
    default:
      return l.items.some((it) => it.answer_hint ?? it.answer) ? 'type-long' : 'write';
  }
}

function ItemPhoto({ item }: { item: { image_url?: string; image_alt?: string; image_credit?: string } }) {
  if (!item.image_url) return null;
  return (
    <figure className="nb-item-photo" style={{ margin: '0 0 12px' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={item.image_url}
        alt={item.image_alt ?? ''}
        loading="lazy"
        style={{ display: 'block', maxWidth: '100%', maxHeight: 280, width: 'auto', height: 'auto' }}
      />
      {item.image_credit ? (
        <figcaption style={{ fontSize: 12.5, color: 'var(--nb-ink-faint)', marginTop: 4 }}>{item.image_credit}</figcaption>
      ) : null}
    </figure>
  );
}

const MAX_TRIES = 3;
/** what the teacher sees as the student's answer when they peeked */
const PEEKED = '👁 podejrzane';

export function GrammarPyramid({ data, blockIds, bare, track }: Props) {
  const levels = useMemo(() => {
    if (!blockIds?.length) return data.levels;
    const set = new Set(blockIds);
    return data.levels.filter((l, i) => {
      const bid = (l as { block_id?: string }).block_id ?? `g${i + 1}`;
      return set.has(bid) || set.has(String(l.level));
    });
  }, [data.levels, blockIds]);

  const [levelIdx, setLevelIdx] = useState(0);
  const tabsRef = useRef<HTMLDivElement>(null);
  const [fillAnswers, setFillAnswers] = useState<Record<string, string>>({});
  const [matchLeft, setMatchLeft] = useState<Record<string, string | null>>({});
  const [matchPairs, setMatchPairs] = useState<Record<string, Record<string, string>>>({});
  const [matchWrong, setMatchWrong] = useState<string | null>(null);
  const [openAnswers, setOpenAnswers] = useState<Record<string, string>>({});
  /** «popraw»: corrected words per item, and items switched to typing the whole sentence */
  const [fixEdits, setFixEdits] = useState<Record<string, FixEdits>>({});
  const [fixWhole, setFixWhole] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<Record<string, boolean | null>>({});
  const [hints, setHints] = useState<Record<string, string | null>>({});
  const [failCounts, setFailCounts] = useState<Record<string, number>>({});
  const [showAnswer, setShowAnswer] = useState<Record<string, boolean>>({});
  const [sbOk, setSbOk] = useState<Record<string, boolean>>({});
  /** items closed after MAX_TRIES wrong tries: the right answer was shown, the item counts as not solved */
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [focusKey, setFocusKey] = useState<string | null>(null);
  /** cloze with a shared bank of fragments (Elementy języka): the gap that the next card goes into */
  const [clozeActive, setClozeActive] = useState<string | null>(null);
  const [also, setAlso] = useState<Record<string, string[]>>({});
  /** «ułóż» order the student got right — to show the solved line again after reopening */
  const [sbGiven, setSbGiven] = useState<Record<string, string>>({});
  /** bumped on reset → remounts the level (clears SentenceBuilding's own state) */
  const [epoch, setEpoch] = useState(0);
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  /** keys answered correctly — read synchronously when moving focus */
  const doneRef = useRef<Record<string, boolean>>({});
  /** last navigation came from the keyboard → keep the Enter flow going on the next level */
  const kbRef = useRef(false);

  /* ── progress in the browser: restore on open, save on every change ─────── */
  const scope = bare ? `pyramid:${data.levels[0]?.block_id ?? 'x'}` : 'pyramid';
  type Snap = {
    levelIdx: number;
    fill: Record<string, string>;
    open: Record<string, string>;
    pairs: Record<string, Record<string, string>>;
    fix?: Record<string, FixEdits>;
    fixWhole?: Record<string, boolean>;
    feedback: Record<string, boolean | null>;
    hints: Record<string, string | null>;
    fails: Record<string, number>;
    showAnswer: Record<string, boolean>;
    sbOk: Record<string, boolean>;
    revealed?: Record<string, boolean>;
    sbGiven: Record<string, string>;
    also: Record<string, string[]>;
  };
  const liveTick = useLiveTick();
  useEffect(() => {
    const snap = loadProgress<Snap>(scope);
    if (snap) {
      setFillAnswers(snap.fill ?? {});
      setOpenAnswers(snap.open ?? {});
      setMatchPairs(snap.pairs ?? {});
      setFixEdits(snap.fix ?? {});
      setFixWhole(snap.fixWhole ?? {});
      setFeedback(snap.feedback ?? {});
      setHints(snap.hints ?? {});
      setFailCounts(snap.fails ?? {});
      setShowAnswer(snap.showAnswer ?? {});
      setSbOk(snap.sbOk ?? {});
      setRevealed(snap.revealed ?? {});
      setSbGiven(snap.sbGiven ?? {});
      setAlso(snap.also ?? {});
      const done: Record<string, boolean> = {};
      Object.entries(snap.feedback ?? {}).forEach(([k, v]) => v === true && (done[k] = true));
      doneRef.current = done;
      if (!bare && typeof snap.levelIdx === 'number' && snap.levelIdx < levels.length) setLevelIdx(snap.levelIdx);
      if (!bare && hasAny(snap.fill, snap.open, snap.pairs, snap.sbOk)) setRestored(true);
    }
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, liveTick]);
  useEffect(() => {
    if (!ready) return;
    saveProgress<Snap>(scope, {
      levelIdx,
      fill: fillAnswers,
      open: openAnswers,
      pairs: matchPairs,
      fix: fixEdits,
      fixWhole,
      feedback,
      hints,
      fails: failCounts,
      showAnswer,
      sbOk,
      revealed,
      sbGiven,
      also,
    });
  }, [ready, scope, levelIdx, fillAnswers, openAnswers, matchPairs, fixEdits, fixWhole, feedback, hints, failCounts, showAnswer, sbOk, revealed, sbGiven, also]);

  /** Drop answers of one level (prefix `${level}-`) or of everything. */
  const resetProgress = (lvl: Level | null) => {
    const prefix = lvl ? `${lvl.level}-` : '';
    const drop = <T,>(r: Record<string, T>) =>
      lvl ? Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith(prefix))) : {};
    setFillAnswers(drop);
    setOpenAnswers(drop);
    setFixEdits(drop);
    setFixWhole(drop);
    setFeedback(drop);
    setHints(drop);
    setFailCounts(drop);
    setShowAnswer(drop);
    setSbOk(drop);
    setRevealed(drop);
    setSbGiven(drop);
    setAlso(drop);
    setMatchPairs((p) => (lvl ? Object.fromEntries(Object.entries(p).filter(([k]) => k !== String(lvl.level))) : {}));
    setMatchLeft({});
    doneRef.current = lvl
      ? Object.fromEntries(Object.entries(doneRef.current).filter(([k]) => !k.startsWith(prefix)))
      : {};
    if (!lvl) {
      clearProgress(scope);
      setLevelIdx(0);
    }
    setRestored(false);
    setEpoch((e) => e + 1);
  };

  const keyFor = (l: Level, id: number | string) => `${l.level}-${id}`;

  /** done / total of checkable items in a level (drives tab badges + progress) */
  const stats = (l: Level) => {
    const items = l.items.filter((it) => hasKey(l, it));
    const total = items.length;
    let done = 0;
    if (l.task_type === 'matching') done = Object.keys(matchPairs[String(l.level)] ?? {}).length;
    else if (l.task_type === 'sentence-building') done = items.filter((it) => sbOk[keyFor(l, it.id)]).length;
    else done = items.filter((it) => feedback[keyFor(l, it.id)] === true).length;
    const missed = items.filter((it) => revealed[keyFor(l, it.id)]).length;
    return { done: Math.min(done, total), total, missed };
  };

  const level = levels[levelIdx];

  const rightsForMatching = useMemo(() => {
    if (!level || level.task_type !== 'matching') return [];
    return shuffle(
      level.items.map((it) => it.answer ?? ''),
      `match-${level.level}`
    );
  }, [level]);

  useEffect(() => {
    if (!kbRef.current) return;
    const t = window.setTimeout(() => {
      const first = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-k]') ?? []).find(
        (f) => !doneRef.current[f.dataset.k ?? '']
      );
      first?.focus({ preventScroll: true });
    }, 450);
    return () => window.clearTimeout(t);
  }, [levelIdx]);

  if (!level) return null;

  const key = (id: number | string) => keyFor(level, id);
  /** shared word bank: words already placed correctly somewhere in this level */
  const usedShared = new Set(
    level.shared_bank?.length
      ? level.items.filter((it) => feedback[key(it.id)] === true).map((it) => fillAnswers[key(it.id)] ?? '')
      : []
  );
  const blockId = level.block_id ?? `g${level.level}`;
  const fixLevel = isFixLevel(level);
  const editLevel = isEditLevel(level);
  const shownInstruction = (s: string) =>
    fixLevel ? fixInstruction(s) : editLevel || level.items.some((it) => gapsOf(level, it)) ? editInstruction(s) : s;

  const record = (item: GrammarPyramidItem, given: string, expected: string, ok: boolean | null) =>
    trackAttempt({
      blockId: track?.blockId ?? blockId,
      itemId: track ? track.itemId(item) : `${blockId}:${item.id}`,
      itemType: level.task_type,
      grammarPoint: item.grammar_point ?? null,
      prompt: item.sentence ?? item.prompt ?? (item.words ? item.words.join(' / ') : null),
      answer: given,
      expected,
      correct: ok,
    });

  const applyCheck = (
    k: string,
    given: string,
    expected: string,
    accept: string[] | undefined,
    item: GrammarPyramidItem
  ) => {
    if (!given.trim()) return;
    const mode = level.diacritics === 'strict' ? 'strict' : 'lenient';
    const caseMode = level.letter_case === 'strict' ? 'strict' : 'lenient';
    const result = answersMatch(given, expected, accept, mode, caseMode);
    record(item, given, expected, result.ok);
    setFeedback((f) => ({ ...f, [k]: result.ok }));
    if (result.ok) {
      doneRef.current[k] = true;
      setAlso((a) => ({ ...a, [k]: otherAnswers(given, expected, accept) }));
    }
    const almost =
      !result.ok &&
      !result.hint &&
      [expected, ...(accept ?? [])].some((a) => stripDiacritics(a) === stripDiacritics(given));
    setHints((h) => ({ ...h, [k]: almost
        ? 'Prawie! Dodaj polskie znaki: ą ć ę ł ń ó ś ź ż.'
        : !result.ok && !result.hint && onlyPunctuationDiffers(given, [expected, ...(accept ?? [])])
          ? 'Słowa są dobre. Sprawdź przecinki.'
          : result.hint }));
    if (!result.ok) {
      const n = (failCounts[k] ?? 0) + 1;
      setFailCounts((c) => ({ ...c, [k]: n }));
      // 3rd miss: the wrong answer is already recorded above → show the right one, close the item
      if (n >= MAX_TRIES) closeRevealed(k, expected);
    }
    return result.ok;
  };

  /** Close an item with the right answer shown; it counts as not solved (3rd miss or «Podejrzyj»). */
  const closeRevealed = (k: string, expected: string) => {
    doneRef.current[k] = true;
    setFillAnswers((a) => ({ ...a, [k]: expected }));
    setOpenAnswers((a) => ({ ...a, [k]: expected }));
    setFeedback((f) => ({ ...f, [k]: true }));
    setHints((h) => ({ ...h, [k]: null }));
    setRevealed((r) => ({ ...r, [k]: true }));
  };

  /** «Podejrzyj»: the student asks for the answer — logged as a miss, then the item closes like after 3 misses. */
  const peek = (k: string, expected: string, item: GrammarPyramidItem) => {
    record(item, PEEKED, expected, false);
    closeRevealed(k, expected);
  };

  /** After a correct answer: next unfinished field of this level, or the «next level» button. */
  const focusNext = (fromK: string) => {
    window.setTimeout(() => {
      const root = listRef.current;
      if (!root) return;
      const fields = Array.from(root.querySelectorAll<HTMLElement>('[data-k]'));
      const i = fields.findIndex((f) => f.dataset.k === fromK);
      const order = [...fields.slice(i + 1), ...fields.slice(0, Math.max(i, 0))];
      const next = bare
        ? fields.slice(i + 1).find((f) => !doneRef.current[f.dataset.k ?? ''])
        : order.find((f) => !doneRef.current[f.dataset.k ?? '']);
      const after = (el: Element) => root.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING && !root.contains(el);
      const later = bare
        ? Array.from(document.querySelectorAll<HTMLElement>('[data-k]')).find(
            (f) => after(f) && f.offsetParent !== null && !f.classList.contains('ok')
          )
        : undefined;
      const target =
        next ?? later ?? document.querySelector<HTMLElement>('.nb-done .nb-btn, .nb-nav .nb-btn.success');
      if (!target) return;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 260);
  };

  const single = levels.length <= 1;
  const oneBlock = blockIds?.length && levels.length === 1 ? levels[0] : null;
  const cur = stats(level);
  const levelDone = cur.total > 0 && cur.done === cur.total;
  const isLast = levelIdx === levels.length - 1;
  const allDone = levels.every((l) => {
    const s = stats(l);
    return s.total === 0 || s.done === s.total;
  });

  const goTo = (i: number) => {
    setLevelIdx(i);
    setFocusKey(null);
    requestAnimationFrame(() => tabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  /**
   * One key does everything: Enter checks; Enter on an already-correct field moves on;
   * Enter on an empty field shakes it instead of failing silently.
   */
  const onEnter = (k: string, value: string, check: () => boolean | undefined) => (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    kbRef.current = true;
    const el = e.currentTarget;
    if (doneRef.current[k]) return focusNext(k);
    if (!value.trim()) {
      el.classList.remove('nb-shake');
      void el.offsetWidth;
      el.classList.add('nb-shake');
      return;
    }
    if (check()) focusNext(k);
  };

  /** Number badge on the left of each item card */
  const Num = ({ n, ok }: { n: number; ok: boolean }) => (
    <span className="nb-item-num" aria-hidden>
      {ok ? <Check strokeWidth={3} /> : n}
    </span>
  );

  /* No explanation after a wrong try — it gave the answer away (Yura, 15.12.2026).
     Only spelling notes (case / Polish letters) stay; the student uses «Podejrzyj» when stuck. */
  const wrongNote = (k: string, _item: GrammarPyramidItem, _expected: string, _onShow: () => void) => {
    const left = Math.max(0, MAX_TRIES - (failCounts[k] ?? 0));
    const tries = (
      <span className="nb-tries">
        {' '}
        {left === 1 ? 'Ostatnia próba.' : `Zostały ${left} próby.`}
      </span>
    );
    return hints[k] ? (
      <Feedback kind="hint">
        {hints[k]}
        {tries}
      </Feedback>
    ) : (
      <Feedback kind="no">
        Jeszcze nie — popraw i sprawdź jeszcze raz.
        {tries}
      </Feedback>
    );
  };

  /** Shown under an item that was closed after MAX_TRIES misses. */
  const revealedNote = (k: string, expected: string, item?: GrammarPyramidItem) =>
    revealed[k] ? (
      <Feedback kind="info">
        Poprawna odpowiedź: <span className="pl">{expected}</span>{/[.!?…]$/.test(expected.trim()) ? '' : '.'} Nie liczy się do wyniku — idziemy dalej.
        {item?.explanation ? <> {item.explanation.replace(/^↳\s*/, '')}</> : null}
      </Feedback>
    ) : null;

  /** The item's «why» — only after it is closed (answered or peeked), never as a hint before. */
  const whyNote = (k: string, item: GrammarPyramidItem) =>
    feedback[k] === true && !revealed[k] && item.explanation ? (
      <Feedback kind="info">{item.explanation.replace(/^↳\s*/, '')}</Feedback>
    ) : null;

  const peekRow = (onPeek: () => void, label?: string) => (
    <div className="nb-peek-row">
      <PeekButton onPeek={onPeek} label={label} />
    </div>
  );

  return (
    <div>
      {bare ? null : (
      <header className="nb-head">
        <p className="nb-eyebrow">{oneBlock ? eyebrowOf(oneBlock) ?? data.eyebrow ?? 'gramatyka' : data.eyebrow ?? 'gramatyka'}</p>
        {/* embed з одним блоком (?blocks=t2): заголовок — назва самої вправи, а не всього файла (Юра, 15.12) */}
        <h1>{oneBlock ? bareName(oneBlock.name) : data.title}</h1>
        {!oneBlock && data.instructions ? <p>{data.instructions}</p> : null}
        {!oneBlock && data.instructions_uk ? <p className="nb-instruction-uk">{data.instructions_uk}</p> : null}
      </header>
      )}

      {!bare ? <RestoredNote show={restored} onDismiss={() => setRestored(false)} /> : null}

      {!single ? (
        <>
          <div className="nb-idx" role="tablist" ref={tabsRef} style={{ scrollMarginTop: 12 }}>
            {levels.map((l, i) => {
              const s = stats(l);
              const done = s.total > 0 && s.done === s.total;
              return (
                <button
                  key={l.level}
                  type="button"
                  role="tab"
                  aria-selected={i === levelIdx}
                  onClick={() => goTo(i)}
                >
                  <span className={`nb-tab-badge${done ? ' done' : ''}`}>
                    {done ? <Check size={13} strokeWidth={3.2} /> : l.level}
                  </span>
                  {bareName(l.name)}
                  {!done && s.done > 0 ? (
                    <span className="nb-tab-count">
                      {s.done}/{s.total}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <Progress done={cur.done} total={cur.total} />
        </>
      ) : null}

      <div style={{ margin: '0 0 14px' }}>
          {!single ? (
            <p className="nb-tape" style={{ margin: '0 0 6px' }}>
              {bareName(level.name)}
            </p>
          ) : null}
          {level.instruction ? (
            <p
              style={
                bare
                  ? { margin: 0, fontWeight: 600, fontSize: 15.5 }
                  : { margin: 0, color: 'var(--nb-ink-soft)', fontSize: 15 }
              }
            >
              {shownInstruction(level.instruction)}
            </p>
          ) : null}
          {level.instruction_uk ? <p className="nb-instruction-uk" style={{ margin: '4px 0 0' }}>{shownInstruction(level.instruction_uk)}</p> : null}
          {!levelDone && (!level.instruction || ['type', 'type-long', 'build', 'order', 'fix', 'edit', 'complete', 'complete-commas'].includes(tipFor(level))) ? (
            <TaskTip kind={tipFor(level)} />
          ) : null}
        </div>

      <div
        className="nb-list"
        key={`${level.level}-${epoch}`}
        ref={listRef}
        onPointerDown={() => {
          kbRef.current = false;
        }}
      >
        {level.task_type === 'matching' && (
          <div className="nb-panel">
            <div className="nb-match">
              <div className="nb-match-col left">
                {level.items.map((item) => {
                  const k = key(item.id);
                  const paired = matchPairs[String(level.level)]?.[String(item.id)];
                  const selected = matchLeft[String(level.level)] === String(item.id);
                  return (
                    <button
                      key={k}
                      type="button"
                      disabled={Boolean(paired)}
                      className={`nb-chip${selected ? ' sel' : ''}${paired ? ' ok' : ''}`}
                      aria-pressed={selected}
                      onClick={() =>
                        setMatchLeft((m) => ({
                          ...m,
                          [String(level.level)]: selected ? null : String(item.id),
                        }))
                      }
                    >
                      {item.prompt}
                      {paired ? <small>{paired}</small> : null}
                    </button>
                  );
                })}
              </div>
              <div className="nb-match-col right">
                {/* уже поєднані праві картки зникають — лишаються тільки ті, що ще в грі */}
                {rightsForMatching
                  .filter((right) => !Object.values(matchPairs[String(level.level)] ?? {}).includes(right))
                  .map((right) => {
                  const used = Object.values(matchPairs[String(level.level)] ?? {}).includes(right);
                  return (
                    <button
                      key={right}
                      type="button"
                      className={`nb-chip${used ? ' used' : ''}${matchWrong === right ? ' no' : ''}`}
                      disabled={used}
                      onClick={() => {
                        const leftId = matchLeft[String(level.level)];
                        if (!leftId) {
                          setMatchWrong(null);
                          return;
                        }
                        const item = level.items.find((it) => String(it.id) === leftId);
                        if (!item) return;
                        const correct = answersMatch(right, String(item.answer ?? ''), item.accept).ok;
                        record(item, right, String(item.answer ?? ''), correct);
                        if (correct) {
                          setMatchPairs((p) => ({
                            ...p,
                            [String(level.level)]: { ...(p[String(level.level)] ?? {}), [leftId]: right },
                          }));
                          setMatchLeft((m) => ({ ...m, [String(level.level)]: null }));
                        } else {
                          const mk = key(item.id);
                          const n = (failCounts[mk] ?? 0) + 1;
                          setFailCounts((c) => ({ ...c, [mk]: n }));
                          if (n >= MAX_TRIES) {
                            // 3rd miss: wrong pick already recorded → pair it correctly, count as not solved
                            const good = String(item.answer ?? '');
                            setMatchPairs((p) => ({
                              ...p,
                              [String(level.level)]: { ...(p[String(level.level)] ?? {}), [leftId]: good },
                            }));
                            setMatchLeft((m) => ({ ...m, [String(level.level)]: null }));
                            setRevealed((r) => ({ ...r, [mk]: true }));
                            return;
                          }
                          setMatchWrong(right);
                          setTimeout(() => setMatchWrong((w) => (w === right ? null : w)), 420);
                        }
                      }}
                    >
                      {right}
                    </button>
                  );
                })}
              </div>
            </div>
            {(() => {
              /* «Podejrzyj» in matching: pairs the selected left card, or the first one still open */
              const lv = String(level.level);
              const pairs = matchPairs[lv] ?? {};
              const open = level.items.filter((it) => !pairs[String(it.id)]);
              if (!open.length) return null;
              const target = open.find((it) => String(it.id) === matchLeft[lv]) ?? open[0];
              return peekRow(() => {
                const good = String(target.answer ?? '');
                record(target, PEEKED, good, false);
                setMatchPairs((p) => ({ ...p, [lv]: { ...(p[lv] ?? {}), [String(target.id)]: good } }));
                setMatchLeft((m) => ({ ...m, [lv]: null }));
                setRevealed((r) => ({ ...r, [key(target.id)]: true }));
              }, matchLeft[lv] && open.some((it) => String(it.id) === matchLeft[lv]) ? 'Podejrzyj parę' : 'Podejrzyj jedną parę');
            })()}
          </div>
        )}

        {level.task_type === 'fill-in-blank' && level.shared_bank?.length ? (
          <div className="nb-cloze-bank nb-shared-bank" aria-label="Słowa do wstawienia">
            {level.shared_bank.map((w) => (
              <span key={w} className={`nb-cloze-word${usedShared.has(w) ? ' used' : ''}`}>
                {w}
              </span>
            ))}
          </div>
        ) : null}
        {(level.task_type === 'fill-in-blank' || level.task_type === 'true-false') &&
          level.items.map((item, idx) => {
            const k = key(item.id);
            const fb = feedback[k];
            const isTF = level.task_type === 'true-false';
            const expected = isTF
              ? item.answer === 'true' || item.answer === 'Prawda'
                ? 'Prawda'
                : 'Fałsz'
              : String(item.answer ?? '');
            const sentence = item.sentence ?? item.prompt ?? '';
            const options = isTF ? undefined : item.options;
            const gap = splitGap(sentence);
            const value = fillAnswers[k] ?? '';
            const accept = item.accept;
            const check = (given = value) => applyCheck(k, given, expected, accept, item);
            const state = fb === true ? ' is-ok' : fb === false ? ' is-no' : '';

            const input = (inline: boolean) => (
              <input
                className={`nb-blank${inline ? ' nb-gap' : ''}${fb === true ? ' ok' : ''}${fb === false ? ' no' : ''}`}
                style={inline ? { width: gapWidth(expected) } : undefined}
                value={value}
                aria-label="Twoja odpowiedź"
                placeholder={inline ? '' : 'Twoja odpowiedź…'}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                data-k={k}
                enterKeyHint="next"
                onFocus={() => setFocusKey(k)}
                onBlur={() => setFocusKey((f) => (f === k ? null : f))}
                onKeyDown={onEnter(k, value, () => check())}
                onChange={(e) => {
                  doneRef.current[k] = false;
                  setFillAnswers((a) => ({ ...a, [k]: e.target.value }));
                  setFeedback((f) => ({ ...f, [k]: null }));
                  setHints((h) => ({ ...h, [k]: null }));
                }}
              />
            );

            return (
              <div key={k} className={`nb-panel nb-item${state}`} style={{ '--i': idx } as CSSProperties}>
                <Num n={idx + 1} ok={fb === true} />
                <div>
                  <ItemPhoto item={item} />

                  {/* sentence: gap rendered in place when the text has one */}
                  {options?.length && gap ? (
                    <p className="nb-q">
                      {gap.before}
                      <span
                        className={`nb-gap-pick${value ? ' filled' : ''}${fb === true ? ' ok' : ''}${fb === false ? ' no' : ''}`}
                        key={value}
                      >
                        {value || '…'}
                      </span>
                      {gap.after}
                    </p>
                  ) : !options?.length && !isTF && gap ? (
                    <p className="nb-q">
                      {gap.before}
                      {input(true)}
                      {gap.after}
                    </p>
                  ) : (
                    <p className="nb-q">{sentence}</p>
                  )}

                  {isTF ? (
                    <div className="nb-row">
                      <div className="nb-tf-row" role="group" aria-label="Prawda czy fałsz">
                        {['Prawda', 'Fałsz'].map((opt) => {
                          const sel = value === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              className={`nb-tf${sel ? ' sel' : ''}${sel && fb === true ? ' ok' : ''}${sel && fb === false ? ' no' : ''}`}
                              aria-pressed={sel}
                              onClick={() => {
                                setFillAnswers((a) => ({ ...a, [k]: opt }));
                                check(opt);
                              }}
                            >
                              <TfLabel v={opt} />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : options?.length && !(level.shared_bank?.length && fb === true) ? (
                    <div className="nb-opts" style={{ marginTop: 12 }}>
                      {options
                        .filter(
                          (opt) =>
                            !level.shared_bank?.length ||
                            opt === value ||
                            !usedShared.has(opt) ||
                            answersMatch(opt, expected, accept, 'lenient', 'lenient').ok
                        )
                        .map((opt) => {
                        const sel = value === opt;
                        const alsoOk =
                          fb === true && !sel && answersMatch(opt, expected, accept, level.diacritics === 'strict' ? 'strict' : 'lenient', level.letter_case === 'strict' ? 'strict' : 'lenient').ok;
                        return (
                          <button
                            key={`${k}-${opt}`}
                            type="button"
                            className={`nb-chip${sel ? ' sel' : ''}${sel && fb === true ? ' ok' : ''}${sel && fb === false ? ' no' : ''}${
                              alsoOk ? ' alt' : fb === true && !sel ? ' faded' : ''
                            }`}
                            aria-pressed={sel}
                            onClick={() => {
                              setFillAnswers((a) => ({ ...a, [k]: opt }));
                              check(opt);
                            }}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="nb-row" style={{ marginTop: gap ? (value.trim() && fb !== true ? 12 : 0) : 10 }}>
                      {!gap ? input(false) : null}
                      {value.trim() && fb !== true ? (
                        <button
                          type="button"
                          className="nb-btn sm nb-appear"
                          onClick={() => {
                            if (check()) focusNext(k);
                          }}
                        >
                          Sprawdź <span className="nb-kbd">Enter</span>
                        </button>
                      ) : null}
                    </div>
                  )}

                  {focusKey === k && fb !== true ? (
                    <PolishKeys
                      hint={
                        value.trim() ? undefined : <>
                          <Key /> sprawdź
                        </>
                      }
                    />
                  ) : null}
                  {fb !== true ? peekRow(() => peek(k, expected, item)) : null}
                  {revealedNote(k, expected, item)}
                  {fb === true && hints[k] ? <Feedback kind="hint">{hints[k]!.replace(/^↳\s*/, '')}</Feedback> : null}
                  {whyNote(k, item)}
                  {fb === true && !isTF && !options?.length ? <AlsoCorrect items={also[k] ?? []} /> : null}
                  {fb === true && options?.length && (also[k]?.length ?? 0) > 0 ? (
                    <Feedback kind="info">Tu pasuje więcej niż jedna odpowiedź — zielone są wszystkie poprawne.</Feedback>
                  ) : null}
                  {fb === false
                    ? wrongNote(k, item, expected, () => {
                        setFillAnswers((a) => ({ ...a, [k]: expected }));
                        setFeedback((f) => ({ ...f, [k]: null }));
                      })
                    : null}
                </div>
              </div>
            );
          })}

        {level.task_type === 'sentence-building' &&
          level.items.map((item, idx) => {
            const k = key(item.id);
            return (
              <div
                key={k}
                className={`nb-panel nb-item${sbOk[k] ? ' is-ok' : ''}`}
                style={{ '--i': idx } as CSSProperties}
              >
                <Num n={idx + 1} ok={Boolean(sbOk[k])} />
                <div>
                  {item.prompt ? <p className="nb-sb-source">{item.prompt}</p> : null}
                  <SentenceBuilding
                    words={item.words ?? []}
                    answer={item.answer ?? ''}
                    accept={item.accept}
                    solved={sbOk[k] ? sbGiven[k] ?? item.answer ?? '' : undefined}
                    onCheck={(given, ok) => {
                      record(item, given, item.answer ?? '', ok);
                      if (ok) {
                        setSbOk((s) => ({ ...s, [k]: true }));
                        setSbGiven((g) => ({ ...g, [k]: given }));
                      } else {
                        const n = (failCounts[k] ?? 0) + 1;
                        setFailCounts((c) => ({ ...c, [k]: n }));
                        if (n >= MAX_TRIES) {
                          setSbOk((s) => ({ ...s, [k]: true }));
                          setSbGiven((g) => ({ ...g, [k]: item.answer ?? '' }));
                          setRevealed((r) => ({ ...r, [k]: true }));
                        }
                      }
                    }}
                  />
                  {!sbOk[k]
                    ? peekRow(() => {
                        record(item, PEEKED, item.answer ?? '', false);
                        setSbOk((s) => ({ ...s, [k]: true }));
                        setSbGiven((g) => ({ ...g, [k]: item.answer ?? '' }));
                        setRevealed((r) => ({ ...r, [k]: true }));
                      })
                    : null}
                  {revealedNote(k, item.answer ?? '', item)}
                </div>
              </div>
            );
          })}

        {/* ── cloze-text: суцільний текст, пропуски {id} прямо в ньому ─────────── */}
        {level.task_type === 'cloze-text' && (() => {
          const byId = new Map(level.items.map((it) => [String(it.id), it]));
          const order = level.items.map((it) => String(it.id));
          const usedOk = new Set(
            level.items.filter((it) => feedback[key(it.id)] === true).map((it) => fillAnswers[key(it.id)] ?? '')
          );
          /* «Elementy języka»: один спільний банк фрагментів a–j для всіх пропусків.
             Вибір — карткою з банку; правильно вставлений фрагмент зникає з банку. */
          /* усі пропуски мають той самий набір варіантів → це теж спільний банк, навіть якщо в JSON його не названо */
          const firstSet = [...(level.items[0]?.options ?? [])].sort().join('\u0001');
          const sameSet =
            level.items.length > 1 && Boolean(firstSet) && level.items.every((it) => [...(it.options ?? [])].sort().join('\u0001') === firstSet);
          const bank = level.bank?.length ? level.bank : sameSet ? level.items[0].options! : [];
          const bankMode =
            bank.length > 0 &&
            level.items.length > 0 &&
            level.items.every((it) => (it.options?.length ?? 0) > 0 && it.options!.every((o) => bank.includes(o)));
          /* усі пропуски з варіантами → пропуск-кнопка + колода карток знизу (для банку і для a/b/c) */
          const cardMode = level.items.length > 0 && level.items.every((it) => (it.options?.length ?? 0) > 0);
          const unsolved = order.filter((id) => feedback[key(id)] !== true);
          const active =
            cardMode && unsolved.length
              ? clozeActive && unsolved.some((id) => key(id) === clozeActive)
                ? clozeActive
                : bankMode
                  ? key(unsolved[0])
                  : null // a/b/c: the menu opens under the gap the student clicks
              : null;
          const letterOf = (o: string) => /^([a-zA-Z])\)\s*/.exec(o)?.[1]?.toLowerCase() ?? '';
          const bodyOf = (o: string) => o.replace(/^[a-zA-Z]\)\s*/, '');
          /** cards for a gap: shared bank minus fragments already placed correctly, or the gap's own a/b/c */
          const deckFor = (k: string) => {
            const it = level.items.find((x) => key(x.id) === k);
            if (!it) return [];
            return bankMode ? bank.filter((w) => !usedOk.has(w)) : it.options ?? [];
          };
          const pickCard = (card: string) => {
            if (!active) return;
            const id = order.find((x) => key(x) === active);
            const item = id ? byId.get(id) : undefined;
            if (!item) return;
            setFillAnswers((a) => ({ ...a, [active]: card }));
            const ok = applyCheck(active, card, String(item.answer ?? ''), item.accept, item);
            const closed = ok || (failCounts[active] ?? 0) + 1 >= MAX_TRIES;
            if (closed) {
              const rest = unsolved.filter((x) => key(x) !== active);
              const after = rest.find((x) => order.indexOf(x) > order.indexOf(id!)) ?? rest[0];
              setClozeActive(after ? key(after) : null);
            }
          };
          const gapEl = (id: string) => {
            const item = byId.get(id);
            if (!item) return <span key={`miss-${id}`}>{`{${id}}`}</span>;
            const k = key(item.id);
            const fb = feedback[k];
            const expected = String(item.answer ?? '');
            const value = fillAnswers[k] ?? '';
            const n = order.indexOf(id) + 1;
            const cls = `nb-blank nb-gap${fb === true ? ' ok' : ''}${fb === false ? ' no' : ''}`;
            const check = (given = value) => applyCheck(k, given, expected, item.accept, item);
            if (cardMode) {
              const isActive = active === k;
              return (
                <Fragment key={k}>
                <button
                  type="button"
                  className={`nb-cloze-slot${fb === true ? ' ok' : ''}${fb === false ? ' no' : ''}${isActive ? ' active' : ''}${value ? '' : ' empty'}`}
                  data-item-id={String(item.id)}
                  data-k={k}
                  data-role="answer-input"
                  data-state={fb === true ? 'correct' : fb === false ? 'wrong' : 'pending'}
                  disabled={fb === true}
                  aria-label={`Luka ${n}${value ? `: ${bodyOf(value)}` : ''}`}
                  aria-pressed={isActive}
                  onClick={() => setClozeActive(isActive && !bankMode ? null : k)}
                  onKeyDown={(e) => {
                    const card = deckFor(k).find((w) => letterOf(w) === e.key.toLowerCase());
                    if (card) {
                      e.preventDefault();
                      pickCard(card);
                    }
                  }}
                >
                  <span className="nb-cloze-slot-n" aria-hidden>
                    {fb === true ? <Check strokeWidth={3} /> : n}
                  </span>
                  {value ? (
                    <span className="nb-cloze-slot-text">
                      {letterOf(value) ? <b>{letterOf(value)} </b> : null}
                      {bodyOf(value)}
                    </span>
                  ) : (
                    <span className="nb-cloze-slot-text">{isActive && bankMode ? 'wybierz fragment…' : '…'}</span>
                  )}
                </button>
                {isActive && !bankMode ? <GapMenu label={`Luka ${n}: wybierz odpowiedź`}>{cardsEl()}</GapMenu> : null}
                </Fragment>
              );
            }
            /* спільний банк без режиму карток: правильно використане слово зникає з інших списків */
            const opts = (item.options ?? []).filter(
              (o) => !bank.length || o === value || o === expected || !usedOk.has(o)
            );
            return (
              <span key={k} className="nb-cloze-gap" data-item-id={String(item.id)} data-state={fb === true ? 'correct' : fb === false ? 'wrong' : 'pending'}>
                <sup className="nb-cloze-n" aria-hidden>{fb === true ? '✓' : n}</sup>
                {item.options?.length ? (
                  <select
                    className={cls}
                    value={value}
                    aria-label={`Luka ${n}`}
                    data-k={k}
                    data-role="answer-input"
                    disabled={fb === true}
                    onChange={(e) => {
                      const v = e.target.value;
                      setFillAnswers((a) => ({ ...a, [k]: v }));
                      if (v) check(v);
                    }}
                  >
                    <option value="">…</option>
                    {opts.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    className={cls}
                    style={{ width: gapWidth(expected) }}
                    value={value}
                    aria-label={`Luka ${n}`}
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    data-k={k}
                    data-role="answer-input"
                    enterKeyHint="next"
                    readOnly={fb === true}
                    onFocus={() => setFocusKey(k)}
                    onBlur={() => setFocusKey((f) => (f === k ? null : f))}
                    onKeyDown={onEnter(k, value, () => check())}
                    onChange={(e) => {
                      doneRef.current[k] = false;
                      setFillAnswers((a) => ({ ...a, [k]: e.target.value }));
                      setFeedback((f) => ({ ...f, [k]: null }));
                      setHints((h) => ({ ...h, [k]: null }));
                    }}
                  />
                )}
                {item.hint ? <span className="nb-cloze-hint">({item.hint})</span> : null}
              </span>
            );
          };
          const paragraphs = String(level.text ?? '').split(/\n\s*\n/);
          /* лише вписані й ще не перевірені (вибір зі списку чи картки перевіряється одразу) */
          const pending = level.items.filter((it) => {
            const k = key(it.id);
            return (fillAnswers[k] ?? '').trim() && (feedback[k] === null || feedback[k] === undefined);
          });
          const wrong = level.items.filter((it) => feedback[key(it.id)] === false && !(cardMode && key(it.id) === active));
          const isDialogue = paragraphs.filter((p) => /^\s*[A-ZĄĆĘŁŃÓŚŹŻ][\p{L}.]{1,24}:\s/u.test(p)).length >= 2;
          const renderPara = (para: string, pi: number) => {
            const who = isDialogue ? /^\s*([A-ZĄĆĘŁŃÓŚŹŻ][\p{L}.]{1,24}):\s*/u.exec(para) : null;
            const body = who ? para.slice(who[0].length) : para;
            const parts = body.split(/(\{[^}\s]+\})/).map((part, i) => {
              const m = /^\{([^}\s]+)\}$/.exec(part);
              return m ? gapEl(m[1]) : <span key={i}>{part}</span>;
            });
            return who ? (
              <p key={pi} className="nb-cloze-p nb-cloze-line">
                <span className="nb-cloze-who">{who[1]}</span>
                <span className="nb-cloze-say">{parts}</span>
              </p>
            ) : (
              <p key={pi} className="nb-cloze-p">
                {parts}
              </p>
            );
          };
          const cardsLeft = (active ? deckFor(active) : bankMode ? bank.filter((w) => !usedOk.has(w)) : []).slice().sort((x, y) => letterOf(x).localeCompare(letterOf(y)));
          const activeId = active ? order.find((x) => key(x) === active) ?? null : null;
          /** the options for the open gap + «Podejrzyj» + a note after a wrong try (function: gapEl above uses it) */
          function cardsEl() {
            if (!active) return null;
            const it = level.items.find((x) => key(x.id) === active);
            const expected = String(it?.answer ?? '');
            return (
              <>
                <span className="nb-cloze-deck-cards">
                  {cardsLeft.map((w) => {
                    const tried = fillAnswers[active] === w && feedback[active] === false;
                    return (
                      <button
                        key={w}
                        type="button"
                        className={`nb-cloze-card${tried ? ' no' : ''}`}
                        data-role="option"
                        onClick={() => pickCard(w)}
                      >
                        {letterOf(w) ? <span className="nb-cloze-card-l">{letterOf(w)}</span> : null}
                        <span className="nb-cloze-card-t">{bodyOf(w)}</span>
                      </button>
                    );
                  })}
                </span>
                {it ? (
                  <span className="nb-peek-row">
                    <PeekButton
                      label={`Podejrzyj lukę ${order.indexOf(String(it.id)) + 1}`}
                      onPeek={() => {
                        peek(active, expected, it);
                        const id = String(it.id);
                        const rest = unsolved.filter((x) => x !== id);
                        const after = rest.find((x) => order.indexOf(x) > order.indexOf(id)) ?? rest[0];
                        setClozeActive(after ? key(after) : null);
                      }}
                    />
                  </span>
                ) : null}
                {it && feedback[active] === false ? (
                  <span className="nb-cloze-deck-note">
                    {wrongNote(active, it, expected, () => {
                      setFillAnswers((a) => ({ ...a, [active]: expected }));
                      setFeedback((f) => ({ ...f, [active]: null }));
                    })}
                  </span>
                ) : null}
              </>
            );
          }
          const deckEl = () =>
            active && bankMode ? (
              <div className="nb-cloze-deck" aria-label="Fragmenty do wstawienia" key="deck">
                <div className="nb-cloze-deck-head">
                  Luka <b>{order.findIndex((x) => key(x) === active) + 1}</b> — wybierz fragment
                  <span className="nb-cloze-deck-sub"> · kliknij kartę{letterOf(cardsLeft[0] ?? '') ? ' albo naciśnij literę' : ''}</span>
                </div>
                {cardsEl()}
              </div>
            ) : null;
          return (
            <div className={`nb-panel nb-cloze${cardMode ? ' nb-cloze-cards' : ''}${isDialogue ? ' is-dialogue' : ''}`}>
              {/* банк над текстом — лише коли пропуски вписуються; де є випадаючі списки, варіанти вже в них */}
              {!cardMode && level.bank?.length && !level.items.every((it) => it.options?.length) ? (
                <div className="nb-cloze-bank" aria-label="Słowa do wstawienia">
                  {level.bank.map((w, i) => (
                    <span key={`${w}-${i}`} className={`nb-cloze-word${usedOk.has(w) ? ' used' : ''}`}>
                      {w}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="nb-cloze-text nb-gap-host">
                {paragraphs.map((para, pi) =>
                  activeId && para.includes(`{${activeId}}`) ? [renderPara(para, pi), deckEl()] : renderPara(para, pi)
                )}
              </div>
              {cardMode && !active && bankMode && cardsLeft.length ? (
                <div className="nb-cloze-deck-spare">
                  Nie pasowały: {cardsLeft.map((w) => <i key={w}>{letterOf(w)}) {bodyOf(w)} </i>)}
                </div>
              ) : null}
              {pending.length > 0 ? (
                <div className="nb-row">
                  <button
                    type="button"
                    className="nb-btn sm nb-appear"
                    data-role="check"
                    onClick={() =>
                      pending.forEach((it) =>
                        applyCheck(key(it.id), fillAnswers[key(it.id)] ?? '', String(it.answer ?? ''), it.accept, it)
                      )
                    }
                  >
                    Sprawdź tekst <span className="nb-kbd">Enter</span>
                  </button>
                </div>
              ) : null}
              {!cardMode && unsolved.length
                ? (() => {
                    /* the gap the student is in (focus stays: the button doesn't take it), else the first open one */
                    const id = unsolved.find((x) => key(x) === focusKey) ?? unsolved[0];
                    const it = byId.get(id)!;
                    return peekRow(
                      () => peek(key(id), String(it.answer ?? ''), it),
                      `Podejrzyj lukę ${order.indexOf(id) + 1}`
                    );
                  })()
                : null}
              {focusKey && level.items.some((it) => key(it.id) === focusKey && !it.options?.length) ? <PolishKeys /> : null}
              {level.items
                .filter((it) => revealed[key(it.id)])
                .map((it) => (
                  <div key={`r-${key(it.id)}`} className="nb-cloze-note">
                    <span className="nb-cloze-n">{order.indexOf(String(it.id)) + 1}</span>
                    {revealedNote(key(it.id), String(it.answer ?? ''), it)}
                  </div>
                ))}
              {wrong.map((it) => {
                const k = key(it.id);
                const expected = String(it.answer ?? '');
                return (
                  <div key={`w-${k}`} className="nb-cloze-note">
                    <span className="nb-cloze-n">{order.indexOf(String(it.id)) + 1}</span>
                    {wrongNote(k, it, expected, () => {
                      setFillAnswers((a) => ({ ...a, [k]: expected }));
                      setFeedback((f) => ({ ...f, [k]: null }));
                    })}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* ── ordering: хронологія. Кожну картку перевіряємо одразу:
             правильна стає на своє місце (зелена), неправильна блимає червоним і повертається. ── */}
        {level.task_type === 'ordering' && (() => {
          const ok = key('__order');
          const ids = level.items.map((it) => String(it.id));
          const byId = new Map(level.items.map((it) => [String(it.id), it]));
          /* a number may be placed in any order; older progress kept only the solved beginning, the same flags work */
          const isPlaced = (id: string) => feedback[key(id)] === true;
          let mixed = shuffle(ids, `order-${blockId}`);
          if (mixed.every((id, i) => id === ids[i])) mixed = [...mixed.slice(1), mixed[0]];
          const failKey = (pos: number) => `${ok}-${pos}`;
          const place = (id: string, shown: boolean) => {
            doneRef.current[key(id)] = true;
            setFeedback((f) => ({ ...f, [key(id)]: true }));
            if (shown) setRevealed((r) => ({ ...r, [key(id)]: true }));
            setFillAnswers((a) => ({ ...a, [ok]: ids.filter((x) => x === id || isPlaced(x)).join('|') }));
          };
          const tryNumber = (pos: number, id: string) => {
            const want = ids[pos];
            const target = byId.get(want)!;
            const good = id === want;
            record(target, byId.get(id)?.prompt ?? id, target.prompt ?? '', good);
            if (good) {
              place(want, false);
              return true;
            }
            const n = (failCounts[failKey(pos)] ?? 0) + 1;
            setFailCounts((c) => ({ ...c, [failKey(pos)]: n }));
            if (n >= MAX_TRIES) place(want, true);
            return false;
          };
          const nextId = ids.find((id) => !isPlaced(id));
          return (
            <div className="nb-panel nb-order">
              <OrderTask
                ids={ids}
                mixed={mixed}
                text={(id) => byId.get(id)?.prompt ?? ''}
                placed={isPlaced}
                missed={(id) => Boolean(revealed[key(id)])}
                fails={(pos) => failCounts[failKey(pos)] ?? 0}
                maxTries={MAX_TRIES}
                onTry={tryNumber}
              />
              {nextId
                ? peekRow(() => {
                    const target = byId.get(nextId)!;
                    record(target, PEEKED, target.prompt ?? '', false);
                    place(nextId, true);
                  }, `Podejrzyj numer ${ids.indexOf(nextId) + 1}`)
                : null}
            </div>
          );
        })()}

        {(level.task_type === 'open-answer' || level.task_type === 'text-transform') &&
          level.items.map((item, idx) => {
            const k = key(item.id);
            const expected = item.answer_hint ?? item.answer ?? '';
            const fb = feedback[k];
            const value = openAnswers[k] ?? '';
            /* «popraw»: words are buttons. A sentence half-typed before this mode existed stays a text field. */
            const canFix = (fixLevel && isFixItem(item)) || (editLevel && canEditByWord(item, 0.01));
            const { sentence: fixFrom, note: fixNote } = splitNote(item.prompt ?? '', String(expected));
            const edits = fixEdits[k] ?? {};
            /* «Dokończ zdanie»: ready words are printed, the rest are gaps; half-typed old answers stay a text field */
            const gaps = canFix ? null : gapsOf(level, item);
            const commas = trainsCommas(level);
            const byGap = Boolean(gaps) && !(fixWhole[k] ?? (!fixEdits[k] && Boolean(value.trim())));
            const gapsFull = !byGap || gaps!.every((p) => 'text' in p || (edits[p.gap] ?? '').trim());
            const byWord = canFix && !(fixWhole[k] ?? (!fixEdits[k] && Boolean(value.trim())));
            const closed = (canFix || Boolean(gaps)) && fb === true;
            const check = () =>
              applyCheck(
                k,
                byWord || (byGap && !commas)
                  ? alignPunctuation(value, [String(expected), ...(item.accept ?? [])], level.letter_case === 'strict')
                  : value,
                expected,
                item.accept,
                item
              );
            const setEdits = (next: FixEdits) => {
              doneRef.current[k] = false;
              setFixEdits((f) => ({ ...f, [k]: next }));
              setOpenAnswers((o) => ({ ...o, [k]: Object.keys(next).length ? joinFix(fixTokens(fixFrom), next) : '' }));
              setFeedback((f) => ({ ...f, [k]: null }));
            };
            return (
              <div
                key={k}
                className={`nb-panel nb-item${fb === true ? ' is-ok' : fb === false ? ' is-no' : ''}`}
                style={{ '--i': idx } as CSSProperties}
              >
                <Num n={idx + 1} ok={fb === true} />
                <div>
                  <ItemPhoto item={item} />
                  {closed ? (
                    <FixedSentence
                      k={k}
                      from={gaps ? gaps.map((p) => ('text' in p ? p.text : '')).join(' ') : fixFrom}
                      text={alignPunctuation(value, [String(expected), ...(item.accept ?? [])])} />
                  ) : byWord ? (
                    <>
                      <FixSentence
                        k={k}
                        tokens={fixTokens(fixFrom)}
                        edits={edits}
                        wrong={fb === false}
                        label={editLevel ? 'Zmień zdanie' : 'Kliknij błędne słowo i popraw je'}
                        note={editLevel ? fixNote : undefined}
                        insert={editLevel ? wordToInsert(fixNote, fixFrom, String(expected)) : null}
                        onEdit={(i, v) => {
                          const next = { ...edits };
                          if (v === null) delete next[i];
                          else next[i] = v;
                          setEdits(next);
                        }}
                        onEnter={onEnter(k, value, check)}
                        onFocusChange={(on) => setFocusKey((f) => (on ? k : f === k ? null : f))}
                      />
                      {fixNote && !editLevel ? <p className="nb-fix-note">{fixNote}</p> : null}
                    </>
                  ) : byGap ? (
                    <>
                      <p className="nb-complete-task">{item.prompt}</p>
                      <CompleteSentence
                        k={k}
                        parts={gaps!}
                        values={edits}
                        state={fb === false ? ' no' : ''}
                        onChange={(g, v) => {
                          const next = { ...edits, [g]: v };
                          doneRef.current[k] = false;
                          setFixEdits((f) => ({ ...f, [k]: next }));
                          setOpenAnswers((o) => ({ ...o, [k]: Object.values(next).some((x) => x.trim()) ? joinGaps(gaps!, next) : '' }));
                          setFeedback((f) => ({ ...f, [k]: null }));
                          setHints((h) => ({ ...h, [k]: null }));
                        }}
                        onEnter={onEnter(k, gapsFull ? value : '', check)}
                        onFocusChange={(on) => setFocusKey((f) => (on ? k : f === k ? null : f))}
                      />
                    </>
                  ) : (
                    <>
                      <p className="nb-q" style={{ marginBottom: 10 }}>
                        {item.prompt}
                      </p>
                      <textarea
                        className={`nb-open${fb === true ? ' ok' : ''}${fb === false ? ' no' : ''}`}
                        value={value}
                        rows={expected ? 1 : 4}
                        style={expected ? { minHeight: 48 } : undefined}
                        placeholder="Twoja odpowiedź…"
                        spellCheck={false}
                        data-k={expected ? k : undefined}
                        enterKeyHint={expected ? 'next' : 'enter'}
                        onFocus={() => setFocusKey(k)}
                        onBlur={() => setFocusKey((f) => (f === k ? null : f))}
                        onKeyDown={expected ? onEnter(k, value, check) : undefined}
                        onChange={(e) => {
                          doneRef.current[k] = false;
                          setOpenAnswers((a) => ({ ...a, [k]: e.target.value }));
                          setFeedback((f) => ({ ...f, [k]: null }));
                        }}
                      />
                    </>
                  )}
                  {/* «Sprawdź» goes ABOVE the Polish keys: clicking it blurs the field, the keys
                      unmount, and a button below them would jump up from under the cursor
                      (first mouse click lost). Same order as in fill-in-blank items. */}
                  {expected && value.trim() && gapsFull && fb !== true ? (
                    <div className="nb-row">
                      <button
                        type="button"
                        className="nb-btn sm nb-appear"
                        // the open word field must not collapse and move the button under the cursor
                        onMouseDown={byWord || byGap ? (e) => e.preventDefault() : undefined}
                        onClick={() => {
                          if (check()) focusNext(k);
                        }}
                      >
                        Sprawdź <span className="nb-kbd">Enter</span>
                      </button>
                    </div>
                  ) : null}
                  {focusKey === k && fb !== true ? (
                    <PolishKeys
                      hint={
                        expected && !value.trim() ? (
                          <>
                            <Key /> sprawdź
                          </>
                        ) : undefined
                      }
                    />
                  ) : null}
                  {expected ? (
                    <>
                      {fb !== true ? (
                        <div className="nb-peek-row">
                          <PeekButton onPeek={() => peek(k, String(expected), item)} />
                          {canFix || gaps ? (
                            <button
                              type="button"
                              className="nb-btn ghost sm nb-peek"
                              onClick={() => {
                                if (byGap) {
                                  setOpenAnswers((o) => ({ ...o, [k]: value }));
                                  setFixWhole((f) => ({ ...f, [k]: true }));
                                } else if (gaps) {
                                  setFixEdits((f) => ({ ...f, [k]: {} }));
                                  setOpenAnswers((o) => ({ ...o, [k]: '' }));
                                  setFeedback((f) => ({ ...f, [k]: null }));
                                  setFixWhole((f) => ({ ...f, [k]: false }));
                                } else if (byWord) {
                                  // the field opens with the sentence already in it: nothing to retype
                                  setOpenAnswers((o) => ({ ...o, [k]: value || fixFrom }));
                                  setFixWhole((f) => ({ ...f, [k]: true }));
                                } else {
                                  setEdits({});
                                  setFixWhole((f) => ({ ...f, [k]: false }));
                                }
                              }}
                            >
                              <Pencil aria-hidden /> {byGap ? 'Napisz całe zdanie' : gaps ? 'Uzupełnij luki' : byWord ? 'Edytuj całe zdanie' : editLevel ? 'Zmieniaj słowa' : 'Poprawiaj słowa'}
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                      {revealedNote(k, String(expected), item)}
                      {whyNote(k, item)}
                      {fb === true && !revealed[k] ? (
                        <Feedback kind="ok">
                          <b>Dobra robota!</b>
                          {hints[k] ? <> {hints[k]!.replace(/^↳\s*/, '')}</> : null}
                        </Feedback>
                      ) : null}
                      {fb === true ? <AlsoCorrect items={also[k] ?? []} /> : null}
                      {fb === false
                        ? wrongNote(k, item, String(expected), () => {
                            setOpenAnswers((a) => ({ ...a, [k]: String(expected) }));
                            setFeedback((f) => ({ ...f, [k]: null }));
                          })
                        : null}
                    </>
                  ) : (
                    <>
                    <div className="nb-row" style={{ marginTop: 6 }}>
                      <span className="nb-counter">
                        {value.trim() ? value.trim().split(/\s+/).length : 0} słów
                      </span>
                    </div>
                    <SendToTeacher
                      text={value}
                      attempt={{
                        blockId,
                        itemId: `${blockId}:${item.id}`,
                        itemType: level.task_type,
                        grammarPoint: item.grammar_point ?? null,
                        prompt: item.prompt ?? null,
                        expected: null,
                      }}
                    />
                    </>
                  )}
                </div>
              </div>
            );
          })}
      </div>

      {levelDone && !bare ? (
        isLast || single ? (
          allDone ? (
            levels.some((l) => stats(l).missed > 0) ? (
              <LevelDone title="Wszystko zrobione!" text="Zadania zamknięte. Do błędnych wrócimy w powtórce." />
            ) : (
              <LevelDone title="Wszystko zrobione!" text="Każde zadanie jest poprawne. Brawo!" />
            )
          ) : (
            <LevelDone
              text="Ten poziom jest gotowy. Zostały jeszcze inne."
              onNext={() => goTo(levels.findIndex((l) => { const s = stats(l); return s.total > 0 && s.done < s.total; }))}
              nextLabel="Do zaległych"
            />
          )
        ) : (
          <LevelDone text={`${cur.total - cur.missed} z ${cur.total} poprawnie.`} onNext={() => goTo(levelIdx + 1)} />
        )
      ) : null}

      {!bare ? (
        <div className="nb-nav">
          {!single && levelIdx > 0 ? (
            <button type="button" className="nb-btn ghost" onClick={() => goTo(levelIdx - 1)}>
              <ArrowLeft aria-hidden /> Poprzedni
            </button>
          ) : (
            <span />
          )}
          <div className="nb-nav-mid">
            <ResetControl
              onResetLevel={single ? undefined : () => resetProgress(level)}
              onResetAll={() => resetProgress(null)}
            />
          </div>
          {!single && !isLast ? (
            <button type="button" className={`nb-btn${levelDone ? ' success' : ' ghost'}`} onClick={() => goTo(levelIdx + 1)}>
              Następny <ArrowRight aria-hidden />
            </button>
          ) : (
            <span />
          )}
        </div>
      ) : null}
    </div>
  );
}

