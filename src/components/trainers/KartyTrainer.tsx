'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { isSpectator, usePersistentState } from '@/lib/embed-progress';
import { trackAttempt } from '@/lib/embed-tracker';
import { TrainerShell, burst, useSay, type TrainerBase } from './core';

/**
 * Karty: картки слів «jeden → dużo» (A0–A2). Як alfabet, але одиниця — слово з картинкою:
 * картинка «оживає» (плаває, підстрибує), у режимі «dużo» розмножується на три; озвучка однини й множини;
 * кольорові групи; картки вилітають по черзі (по 70 мс), персонаж «вистрибує»; «Umiem»; мініперевірка «вибери множину».
 *
 * Картинки: {image_base}/{img}.webp (на сайті — /media/…, дзеркало ElevenLabs → Supabase, src/app/api/media).
 * Озвучка: {audio_base}/audio/{a}.mp3 і {ap}.mp3 (на сайті — /audio/…, ElevenLabs через src/content/audio).
 */
export type KartaItem = {
  id: string;
  w: string; // однина
  p?: string; // множина
  pe?: string; // закінчення множини, яке підсвічуємо (y, i, e, a, ie…)
  t: string; // переклад
  g: string; // група
  img: string;
  a?: string; // аудіо однини
  ap?: string; // аудіо множини
  rule?: string; // коротке правило (польською): «r → -y»
  wrong?: string[]; // хибні множини для перевірки
};
export type KartyData = TrainerBase & {
  image_base: string;
  audio_base?: string;
  check_instruction_uk?: string;
  card_groups: { id: string; icon: string; label: string; video?: string; poster?: string }[];
  items: KartaItem[];
};

function Ending({ word, end }: { word: string; end?: string }) {
  if (!end || !word.endsWith(end)) return <>{word}</>;
  return (
    <>
      {word.slice(0, word.length - end.length)}
      <b className="kend">{end}</b>
    </>
  );
}

function Pic({ base, img, many, big }: { base: string; img: string; many?: boolean; big?: boolean }) {
  const src = `${base}/${img}.webp`;
  return (
    <div className={`kpic${big ? ' big' : ''}${many ? ' many' : ''}`} aria-hidden="true">
      <img src={src} alt="" loading="lazy" className="k0" />
      {many && (
        <>
          <img src={src} alt="" className="k1" />
          <img src={src} alt="" className="k2" />
        </>
      )}
    </div>
  );
}

function shuffle<T>(a: T[]): T[] {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
}

type KQuizState = {
  /** питання: id картки й варіанти в тому порядку, як їх бачить учень */
  q: { id: string; o: string[] }[];
  i: number;
  ok: number;
  pick: string | null;
  /** усі відповіді: id картки й обраний варіант */
  log: { id: string; a: string }[];
  [k: string]: unknown;
};
const KEMPTY: KQuizState = { q: [], i: 0, ok: 0, pick: null, log: [] };

function makeQs(pool: KartaItem[]): KQuizState['q'] {
  return shuffle(pool.filter((x) => x.p))
    .slice(0, Math.min(6, pool.length))
    .map((x) => ({ id: x.id, o: shuffle([x.p!, ...(x.wrong ?? []).slice(0, 2)]) }));
}

/** Вікторина групи; стан — у localStorage учня (embed-progress): повертається туди ж, викладач у «Дивитися» бачить хід. */
function Quiz({ data, pool, say, blockId }: { data: KartyData; pool: KartaItem[]; say: (s?: string | null, t?: string) => void; blockId: string }) {
  const { value: st, setValue: setSt, ready } = usePersistentState<KQuizState>(`quiz:${blockId}`, KEMPTY);
  const spectator = typeof window !== 'undefined' && isSpectator();
  const byId = useMemo(() => new Map(data.items.map((x) => [x.id, x])), [data.items]);
  const stale = st.q.some((x) => !byId.has(x.id));
  useEffect(() => {
    if (!spectator && ready && (st.q.length === 0 || stale)) setSt({ ...KEMPTY, q: makeQs(pool) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.q.length, stale, spectator, ready]);

  const { i, ok, pick } = st;
  const qd = stale ? undefined : st.q[i];
  const q = qd ? byId.get(qd.id) : undefined;

  // після відповіді — пауза й наступне питання (і після повернення до вправи посеред паузи)
  useEffect(() => {
    if (spectator || !pick || !q) return;
    const tm = window.setTimeout(() => setSt((s) => ({ ...s, pick: null, i: s.i + 1 })), pick === q.p ? 1100 : 1700);
    return () => window.clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick, i, spectator]);

  const log = spectator && st.log?.length ? (
    <div className="qlog" aria-label="Odpowiedzi ucznia">
      {st.log.map((r, k) => {
        const it = byId.get(r.id);
        const right = r.a === it?.p;
        return (
          <span key={k} className={`qlog-i${right ? ' ok' : ' no'}`}>
            {k + 1}. {it?.w} → {right ? `✓ ${r.a}` : `✗ ${r.a} (✓ ${it?.p ?? ''})`}
          </span>
        );
      })}
    </div>
  ) : null;

  if (!st.q.length || stale) return <div className="quiz" />;
  if (!q)
    return (
      <div className="done">
        <div className="big">
          {ok} / {st.q.length}
        </div>
        <p>{ok === st.q.length ? 'Brawo! Wszystko dobrze.' : 'Dobrze! Spróbuj jeszcze raz.'}</p>
        {log}
      </div>
    );
  const choose = (o: string, el: HTMLElement) => {
    if (spectator || pick) return;
    const right = o === q.p;
    trackAttempt({ blockId, itemId: `karty:${q.id}`, itemType: 'choice', grammarPoint: 'liczba-mnoga-mianownik', prompt: q.w, answer: o, correct: right });
    setSt((s) => ({ ...s, pick: o, ok: s.ok + (right ? 1 : 0), log: [...(s.log ?? []), { id: q.id, a: o }] }));
    if (right) {
      burst(el);
      say(q.ap, q.p);
    }
  };
  return (
    <div className="quiz" data-block-id={blockId}>
      <div className="qprompt">
        {i + 1} / {st.q.length} · <b>jeden {q.w}</b> — a dużo?
      </div>
      <Pic base={data.image_base} img={q.img} many big />
      <div className="kopts">
        {qd!.o.map((o) => (
          <button
            type="button"
            key={o}
            className={`qopt kopt${pick ? (o === q.p ? ' ok' : o === pick ? ' no' : '') : ''}`}
            disabled={spectator}
            onClick={(e) => choose(o, e.currentTarget)}
          >
            {o}
          </button>
        ))}
      </div>
      {pick && pick !== q.p && <div className="krule">✓ {q.p}{q.rule ? ` · ${q.rule}` : ''}</div>}
      {log}
    </div>
  );
}

export function KartyTrainer({ data }: { data: KartyData }) {
  const say = useSay(data.audio_base ?? data.asset_base);
  // група, відкрита картка й «Sprawdź się» — у збереженому стані: учень повертається туди ж, викладач у «Дивитися» бачить те саме
  const { value, setValue, reset } = usePersistentState<{ known: Record<string, boolean>; f?: string; cur?: string | null; chk?: string | null }>(
    'karty',
    { known: {} }
  );
  const known = value.known ?? {};
  const filter = value.f ?? data.card_groups[0]?.id ?? 'all';
  const cur = (value.cur && data.items.find((l) => l.id === value.cur)) || null;
  const checking = value.chk ?? null;
  const setFilter = (f: string) => setValue((v) => ({ ...v, f }));
  const setCur = (l: KartaItem | null) => setValue((v) => ({ ...v, cur: l?.id ?? null }));
  const setChecking = (g: string | null) => setValue((v) => ({ ...v, chk: g }));
  const [many, setMany] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const list = useMemo(() => data.items.filter((l) => filter === 'all' || l.g === filter), [data.items, filter]);
  const knownCount = data.items.filter((l) => known[l.id]).length;
  const pct = Math.round((knownCount / data.items.length) * 100);
  const groupDone = filter !== 'all' && list.length > 0 && list.every((l) => known[l.id]);

  const open = (l: KartaItem) => {
    setCur(l);
    setMany(false);
    setChecking(null);
    say(l.a, l.w);
    requestAnimationFrame(() => stageRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  const showMany = () => {
    if (!cur) return;
    setMany(true);
    say(cur.ap, cur.p);
  };
  const toggle = (el: HTMLElement) => {
    if (!cur) return;
    const on = !known[cur.id];
    setValue((v) => ({ ...v, known: { ...(v.known ?? {}), [cur.id]: on } }));
    trackAttempt({ blockId: 'karty', itemId: `karty:${cur.id}`, itemType: 'self-check', grammarPoint: 'liczba-mnoga-mianownik', prompt: cur.w, answer: on ? 'umiem' : 'jeszcze nie', correct: null });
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
          {knownCount} / {data.items.length}
        </div>
        <button type="button" className="ww-btn ww-btn-ghost ww-btn-sm" onClick={reset}>
          Od nowa
        </button>
      </div>

      <div className="groups" role="tablist">
        {data.card_groups.map((g) => (
          <button
            type="button"
            key={g.id}
            className="chip"
            aria-pressed={filter === g.id}
            onClick={() => {
              setFilter(g.id);
              setChecking(null);
              setCur(null);
            }}
          >
            {g.icon} {g.label}
          </button>
        ))}
        <button type="button" className="chip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
          Wszystko
        </button>
      </div>

      <div className="stage" ref={stageRef}>
        {cur && (
          <div className="card kcard" data-g={cur.g} data-item-id={`karty:${cur.id}`} role="dialog" aria-label={`${cur.w} — ${cur.p ?? ''}`}>
            <button type="button" className="ww-btn ww-btn-ghost ww-btn-sm x" aria-label="Zamknij" onClick={() => setCur(null)}>
              ✕
            </button>
            <div className="kswitch" role="tablist">
              <button type="button" className="chip" aria-pressed={!many} onClick={() => { setMany(false); say(cur.a, cur.w); }}>
                1 · jeden
              </button>
              {cur.p && (
                <button type="button" className="chip" aria-pressed={many} onClick={showMany}>
                  3 · dużo
                </button>
              )}
            </div>
            <Pic base={data.image_base} img={cur.img} many={many} big key={`${cur.id}-${many}`} />
            <div className="word">{many && cur.p ? <Ending word={cur.p} end={cur.pe} /> : cur.w}</div>
            <div className="tr">{cur.t}</div>
            {many && cur.rule && <div className="sound">{cur.rule}</div>}
            <div className="cardbtns">
              <button type="button" className="ww-btn" data-role="play" onClick={() => (many ? say(cur.ap, cur.p) : say(cur.a, cur.w))}>
                🔊 Posłuchaj
              </button>
              {!many && cur.p && (
                <button type="button" className="ww-btn ww-btn-accent" onClick={showMany}>
                  ➕ A dużo?
                </button>
              )}
              <button type="button" className="ww-btn ww-btn-primary" data-role="check" onClick={(e) => toggle(e.currentTarget)}>
                {known[cur.id] ? 'Jeszcze nie ✗' : 'Umiem ✓'}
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
      <div className="grid kgrid" key={filter}>
        {list.map((l, idx) => (
          <button
            type="button"
            key={l.id}
            className={`tile ktile${known[l.id] ? ' known' : ''}`}
            data-g={l.g}
            data-item-id={`karty:${l.id}`}
            data-state={known[l.id] ? 'correct' : 'pending'}
            style={{ '--i': idx } as CSSProperties}
            aria-label={`${l.w} — ${l.p ?? ''}`}
            onClick={() => open(l)}
          >
            <Pic base={data.image_base} img={l.img} />
            <span className="kw">{l.w}</span>
            {l.p && (
              <span className="wd">
                <Ending word={l.p} end={l.pe} />
              </span>
            )}
          </button>
        ))}
      </div>
      )}

      {filter !== 'all' && (
        <div className="check">
          {checking === filter ? (
            <>
              {data.check_instruction_uk && <div className="qprompt">{data.check_instruction_uk}</div>}
              <Quiz key={filter} data={data} pool={list} say={say} blockId={`karty-check-${filter}`} />
            </>
          ) : (
            <div className="row" style={{ justifyContent: 'center', display: 'flex', marginTop: 16 }}>
              <button type="button" className={`ww-btn${groupDone ? ' ww-btn-primary pulse' : ''}`} onClick={() => { setCur(null); setChecking(filter); }}>
                ✅ Sprawdź się: {Math.min(6, list.length)} pytań
              </button>
            </div>
          )}
        </div>
      )}
    </TrainerShell>
  );
}
