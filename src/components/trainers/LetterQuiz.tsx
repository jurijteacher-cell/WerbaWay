'use client';

import { useEffect, useMemo } from 'react';
import { isSpectator, usePersistentState } from '@/lib/embed-progress';
import { trackAttempt } from '@/lib/embed-tracker';
import { Anim, burst, shuffle, useSay } from './core';

export type QuizLetter = { c: string; w: string; a: string; t?: string; g?: string; ma?: string };

type Q = { target: QuizLetter; opts: QuizLetter[] };

function build(pool: QuizLetter[], all: QuizLetter[], n: number): Q[] {
  const out: Q[] = [];
  let bag: QuizLetter[] = [];
  for (let i = 0; i < n; i++) {
    if (!bag.length) bag = shuffle(pool);
    const target = bag.pop()!;
    const others = shuffle(all.filter((l) => l.c !== target.c)).slice(0, 3);
    out.push({ target, opts: shuffle([target, ...others]) });
  }
  return out;
}

/** Стан вікторини — у localStorage учня (embed-progress): учень повертається туди ж, викладач у «Дивитися» бачить хід. */
type QuizState = {
  /** питання: t — правильна літера, o — варіанти в тому порядку, як їх бачить учень */
  q: { t: string; o: string[] }[];
  i: number;
  score: number;
  streak: number;
  /** що учень натиснув у поточному питанні (до переходу на наступне) */
  picked: string | null;
  played: boolean;
  /** усі відповіді: t — правильна, a — обрана */
  log: { t: string; a: string }[];
  [k: string]: unknown;
};

const EMPTY: QuizState = { q: [], i: 0, score: 0, streak: 0, picked: null, played: false, log: [] };

/**
 * Звучить слово — учень обирає літеру, яка в ньому є. Звук не вмикається сам.
 * `blockId` — для результатів (sluchaj-wybierz / alfabet-check-<група>) і для збереженого стану.
 */
export function LetterQuiz({
  base,
  audioBase,
  pool,
  all,
  n,
  blockId,
  pics = true,
  onDone,
}: {
  base: string;
  /** Озвучка з іншого місця (див. TrainerBase.audio_base); анімації — з base. */
  audioBase?: string;
  pool: QuizLetter[];
  all: QuizLetter[];
  n: number;
  blockId: string;
  /** false — the words of this lesson have no pictures (numbers, days, questions) */
  pics?: boolean;
  onDone?: (score: number, total: number) => void;
}) {
  const say = useSay(audioBase ?? base);
  const { value: st, setValue: setSt, ready } = usePersistentState<QuizState>(`quiz:${blockId}`, EMPTY);
  const spectator = typeof window !== 'undefined' && isSpectator();
  const byC = useMemo(() => {
    const m = new Map<string, QuizLetter>();
    for (const l of [...all, ...pool]) if (!m.has(l.c)) m.set(l.c, l);
    return m;
  }, [all, pool]);

  // питання генеруються лише в браузері (на сервері Math.random дав би інший порядок) і лише в учня
  const stale = st.q.length > 0 && st.q.some((x) => !byC.has(x.t) || x.o.some((c) => !byC.has(c)));
  useEffect(() => {
    if (spectator || !ready) return;
    if (st.q.length === 0 || stale) {
      setSt({ ...EMPTY, q: build(pool, all, n).map((x) => ({ t: x.target.c, o: x.opts.map((o) => o.c) })) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.q.length, stale, spectator, ready]);

  const qs: Q[] | null = useMemo(
    () => (st.q.length && !stale ? st.q.map((x) => ({ target: byC.get(x.t)!, opts: x.o.map((c) => byC.get(c)!) })) : null),
    [st.q, stale, byC]
  );
  const { i, score, streak, picked, played } = st;
  const q = qs?.[i];
  const done = !!qs && i >= qs.length;

  // після відповіді — пауза й наступне питання (і після повернення до вправи, якщо учень пішов посеред паузи)
  useEffect(() => {
    if (spectator || !picked || !q) return;
    const ok = picked === q.target.c;
    const tm = window.setTimeout(() => {
      setSt((s) => {
        const nx = s.i + 1;
        if (nx >= s.q.length) onDone?.(s.score, s.q.length);
        return { ...s, picked: null, played: false, i: nx };
      });
    }, ok ? 2000 : 3000);
    return () => window.clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, i, spectator]);

  const restart = () => {
    if (spectator) return;
    setSt({ ...EMPTY, q: build(pool, all, n).map((x) => ({ t: x.target.c, o: x.opts.map((o) => o.c) })) });
  };

  const pick = (o: QuizLetter, el: HTMLElement) => {
    if (spectator || !q || picked) return;
    const ok = o.c === q.target.c;
    trackAttempt({
      blockId,
      itemId: `${blockId}:${q.target.c}`,
      itemType: 'sluchaj-wybierz',
      grammarPoint: 'wymowa-glosek',
      prompt: q.target.w,
      answer: o.c,
      expected: q.target.c,
      correct: ok,
    });
    setSt((s) => ({
      ...s,
      picked: o.c,
      score: s.score + (ok ? 1 : 0),
      streak: ok ? s.streak + 1 : 0,
      log: [...(s.log ?? []), { t: q.target.c, a: o.c }],
    }));
    if (ok) burst(el);
  };

  const word = q && picked ? q.target : null;

  // викладачеві («Дивитися»): усі відповіді учня по черзі
  const log = spectator && st.log?.length ? (
    <div className="qlog" aria-label="Odpowiedzi ucznia">
      {st.log.map((r, k) => {
        const ok = r.a === r.t;
        const w = byC.get(r.t)?.w;
        return (
          <span key={k} className={`qlog-i${ok ? ' ok' : ' no'}`} title={w}>
            {k + 1}. {w ? <b>{w}</b> : null} {ok ? `✓ ${r.a}` : `✗ ${r.a} → ${r.t}`}
          </span>
        );
      })}
    </div>
  ) : null;

  if (!qs) return <div className="quiz" />;
  if (done)
    return (
      <div className="quiz" data-state="done">
        <div className="big">
          {score} / {qs.length}
        </div>
        {!spectator && (
          <button type="button" className="ww-btn ww-btn-primary" style={{ marginTop: 12 }} onClick={restart}>
            Jeszcze raz
          </button>
        )}
        {log}
      </div>
    );
  return (
    <div className="quiz">
      <button
        type="button"
        className={`ww-btn ww-btn-primary ww-btn-lg${played ? '' : ' pulse'}`}
        data-role="play"
        onClick={() => {
          if (!spectator) setSt((s) => ({ ...s, played: true }));
          say(q!.target.a, q!.target.w);
        }}
      >
        🔊 Posłuchaj
      </button>
      {/* the picture loads together with the question and only becomes visible after the answer: no late pop-in.
          The word is written nowhere before the answer, for the teacher too (Yura, 24.12.2026). */}
      {pics && (
        <div className={`qanim${word ? ' on' : ''}`} key={`${i}-${q!.target.c}`}>
          <Anim base={base} slug={q!.target.ma ?? q!.target.a} eager />
        </div>
      )}
      <div className="qword">
        {word ? (
          <>
            <b>{word.w}</b>
            {word.t ? ` — ${word.t}` : ''}
          </>
        ) : null}
      </div>
      <div className="qopts">
        {q!.opts.map((o) => {
          const state = !picked ? 'pending' : o.c === q!.target.c ? 'correct' : o.c === picked ? 'wrong' : 'pending';
          return (
            <button
              type="button"
              key={o.c}
              className={`qopt${state === 'correct' ? ' ok' : state === 'wrong' ? ' no' : ''}`}
              data-role="option"
              data-item-id={`${blockId}:${q!.target.c}`}
              data-state={state}
              data-correct={o.c === q!.target.c ? '' : undefined}
              disabled={spectator}
              onClick={(e) => pick(o, e.currentTarget)}
            >
              {o.c}
            </button>
          );
        })}
      </div>
      <div className="score">
        <span>
          Punkty: <b>{score}</b>
        </span>
        <span>
          Z rzędu: <b>{streak}</b>
        </span>
        <span>
          Pytanie: <b>{i + 1}</b>/{qs.length}
        </span>
      </div>
      {log}
    </div>
  );
}
