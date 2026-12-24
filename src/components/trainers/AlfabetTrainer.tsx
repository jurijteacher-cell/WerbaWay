'use client';

import { useMemo, useRef } from 'react';
import { usePersistentState } from '@/lib/embed-progress';
import { trackAttempt } from '@/lib/embed-tracker';
import { Anim, TrainerShell, burst, useSay, type TrainerBase } from './core';
import { LetterQuiz } from './LetterQuiz';

/** m — мнемоніка «форма літери → образ → слово на цей звук», ma — анімація образу (грузинський курс) */
export type Letter = { c: string; n: string; s: string; w: string; t: string; g: string; a: string; r?: string; m?: string; ma?: string; mk?: string };
export type AlfabetData = TrainerBase & {
  check_instruction_uk?: string;
  /** підпис над літерою на картці («litera», для грузинської — «ასო»); типово польський */
  letter_label?: string;
  letter_groups: { id: string; icon: string; label: string }[];
  letters: Letter[];
};

const RODZ: Record<string, string> = {
  m: 'rodzaj męski · czyta mężczyzna',
  z: 'rodzaj żeński · czyta kobieta',
  n: 'rodzaj nijaki · czyta dziecko',
  pm: 'liczba mnoga · czyta mężczyzna',
  pz: 'liczba mnoga · czyta kobieta',
};

/** Сітка 32 літер + 7 двознаків: картка з літерою, словом, анімацією й озвучкою; кольорові групи; «Umiem». */
export function AlfabetTrainer({ data }: { data: AlfabetData }) {
  const base = data.asset_base;
  const say = useSay(data.audio_base ?? base);
  // група, відкрита картка й «Sprawdź się» теж у збереженому стані: учень повертається туди ж, викладач у «Дивитися» бачить те саме
  const { value, setValue, reset } = usePersistentState<{ known: Record<string, boolean>; f?: string; cur?: string | null; chk?: string | null }>(
    'alfabet',
    { known: {} }
  );
  const known = value.known ?? {};
  const filter = value.f ?? 'all';
  const cur = (value.cur && data.letters.find((l) => l.c === value.cur)) || null;
  const checking = value.chk ?? null;
  const setFilter = (f: string) => setValue((v) => ({ ...v, f }));
  const setCur = (l: Letter | null) => setValue((v) => ({ ...v, cur: l?.c ?? null }));
  const setChecking = (g: string | null) => setValue((v) => ({ ...v, chk: g }));
  const stageRef = useRef<HTMLDivElement>(null);

  const list = useMemo(() => data.letters.filter((l) => filter === 'all' || l.g === filter), [data.letters, filter]);
  const knownCount = data.letters.filter((l) => known[l.c]).length;
  const pct = Math.round((knownCount / data.letters.length) * 100);
  const groupDone = filter !== 'all' && list.length > 0 && list.every((l) => known[l.c]);

  const open = (l: Letter) => {
    setCur(l);
    setChecking(null);
    requestAnimationFrame(() => stageRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  const toggle = (el: HTMLElement) => {
    if (!cur) return;
    const on = !known[cur.c];
    setValue((v) => ({ ...v, known: { ...(v.known ?? {}), [cur.c]: on } }));
    trackAttempt({
      blockId: 'alfabet',
      itemId: `alfabet:${cur.c}`,
      itemType: 'self-check',
      grammarPoint: 'wymowa-glosek',
      prompt: cur.c,
      answer: on ? 'umiem' : 'jeszcze nie',
      correct: null,
    });
    if (on) burst(el);
    setCur(null);
  };

  return (
    <TrainerShell data={data}>
      <div className="progress">
        <div className="bar">
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="pcount">
          {knownCount} / {data.letters.length}
        </div>
        <button type="button" className="ww-btn ww-btn-ghost ww-btn-sm" onClick={reset}>
          Od nowa
        </button>
      </div>

      <div className="groups" role="tablist">
        <button type="button" className="chip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
          Wszystko
        </button>
        {data.letter_groups.map((g) => (
          <button
            type="button"
            key={g.id}
            className="chip"
            aria-pressed={filter === g.id}
            onClick={() => {
              setFilter(g.id);
              setChecking(null);
            }}
          >
            {g.icon} {g.label}
          </button>
        ))}
      </div>

      <div className="stage" ref={stageRef}>
        {cur && (
          <div className="card" data-g={cur.g} data-item-id={`alfabet:${cur.c}`} role="dialog" aria-label={`${cur.c} — ${cur.w}`}>
            <button type="button" className="ww-btn ww-btn-ghost ww-btn-sm x" aria-label="Zamknij" onClick={() => setCur(null)}>
              ✕
            </button>
            <div className="lname">{data.letter_label ?? 'litera'} „{cur.n}”</div>
            <div className="bigch draw" key={cur.c}>
              {cur.c}
            </div>
            <div className="sound">
              {cur.s}
            </div>
            {cur.r && RODZ[cur.r] && <div className="rodz">{RODZ[cur.r]}</div>}
            {cur.m ? (
              <>
                {/* асоціація замість слова-прикладу: образ за формою літери + підказка */}
                <Anim base={base} slug={cur.ma ?? cur.a} className="animbig" eager key={`m-${cur.ma ?? cur.a}`} />
                <div className="word">{cur.mk ?? cur.w}</div>
                <div className="mnemotxt mnemoline">{cur.m}</div>
              </>
            ) : (
              <>
                <Anim base={base} slug={cur.a} className="animbig" eager key={`a-${cur.a}`} />
                <div className="word">{cur.w}</div>
                <div className="tr">{cur.t}</div>
              </>
            )}
            <div className="cardbtns">
              <button type="button" className="ww-btn" data-role="play" onClick={() => say(cur.a, cur.w)}>
                🔊 Posłuchaj
              </button>
              <button type="button" className="ww-btn ww-btn-primary" data-role="check" onClick={(e) => toggle(e.currentTarget)}>
                {known[cur.c] ? 'Jeszcze nie ✗' : 'Umiem ✓'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* under a check the cards are hidden: the answer must not be readable on them (Yura, 24.12.2026) */}
      {filter !== 'all' && checking === filter ? (
        <button type="button" className="ww-btn ww-btn-ghost ww-btn-sm" onClick={() => setChecking(null)}>
          ← Wróć do kart
        </button>
      ) : (
      <div className="grid">
        {list.map((l) => (
          <button
            type="button"
            key={l.c}
            className={`tile${known[l.c] ? ' known' : ''}`}
            data-g={l.g}
            data-item-id={`alfabet:${l.c}`}
            data-state={known[l.c] ? 'correct' : 'pending'}
            aria-label={`${l.c} — ${l.w}`}
            onClick={() => open(l)}
          >
            <div className="box">
              <Anim base={base} slug={l.ma ?? l.a} />
            </div>
            <span className="ch">{l.c}</span>
            <span className="wd">{l.mk ?? l.w}</span>
          </button>
        ))}
      </div>
      )}

      {filter !== 'all' && (
        <div className="check">
          {checking === filter ? (
            <>
              {data.check_instruction_uk && <div className="qprompt">{data.check_instruction_uk}</div>}
              <LetterQuiz
                key={filter}
                base={base}
                audioBase={data.audio_base}
                pool={list}
                all={list.length >= 4 ? list : data.letters}
                n={Math.min(5, Math.max(3, list.length))}
                blockId={`alfabet-check-${filter}`}
              />
            </>
          ) : (
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className={`ww-btn${groupDone ? ' ww-btn-primary' : ''}`} onClick={() => { setCur(null); setChecking(filter); }}>
                ✅ Sprawdź się: {Math.min(5, Math.max(3, list.length))} pytań
              </button>
            </div>
          )}
        </div>
      )}
    </TrainerShell>
  );
}
