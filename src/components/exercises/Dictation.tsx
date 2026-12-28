'use client';

/**
 * Диктанти — розділ «Письмо» (docs/WRITING.md). Вісім видів, одне вікно /embed/<урок>/pisanie?blocks=<id>.
 * Кожне слово — окремий блок і перевіряється окремо: зелене закрите, червоне учень виправляє сам (без підказки),
 * відповідь — лише через «Podejrzyj». Запису немає (`audio_base` у JSON порожній) → «Nagranie wkrótce».
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, Eye, Turtle, Volume2 } from 'lucide-react';
import { isSpectator, readAllProgress, usePersistentState } from '@/lib/embed-progress';
import { getAccessToken } from '@/lib/embed-auth';
import { trackAttempt } from '@/lib/embed-tracker';
import { dictTokens, plainDict, sameDictWord, type DictBlock, type DictData, type DictItem, type DictToken } from '@/lib/dictation';
import { Anim } from '@/components/trainers/core';
import { Feedback, PeekButton, PolishKeys, ResetControl } from './nb-ui';
import './dictation.css';

/** Слово з помилкою: повертається в «Moje błędy». Самодостатнє — той диктант збирає слова з усіх уроків. */
type Miss = { t: number; text: string; i: number; label?: string; audio?: string };
type State = {
  /** вписане: «<пункт>:<слово>» → текст */
  w: Record<string, string>;
  /** стан слова */
  s: Record<string, 'ok' | 'no' | 'peek'>;
  /** помилки */
  m: Record<string, Miss>;
  /** bledy: пункти цього диктанту й коли слово написано правильно */
  l: Record<string, DictItem>;
  g: Record<string, number>;
};
const EMPTY: State = { w: {}, s: {}, m: {}, l: {}, g: {} };

/* ── запис ───────────────────────────────────────────────────────────────── */

let playing: HTMLAudioElement | null = null;

function Player({ src, label }: { src: string | null; label?: string }) {
  const own = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => own.current?.pause(), []);
  const play = (rate: number) => {
    if (!src) return;
    const a = (own.current ??= new Audio(src));
    if (playing && playing !== a) playing.pause();
    playing = a;
    a.currentTime = 0;
    a.playbackRate = rate;
    void a.play().catch(() => undefined);
  };
  // фокус лишається в полі: можна слухати й писати далі
  const keep = (e: { preventDefault(): void }) => e.preventDefault();
  return (
    <div className="nb-dt-play">
      {label ? <p className="nb-dt-label">{label}</p> : null}
      {src ? (
        <>
          <button type="button" className="nb-btn sm" data-role="play" onMouseDown={keep} onClick={() => play(1)}>
            <Volume2 aria-hidden /> Posłuchaj
          </button>
          <button type="button" className="nb-btn ghost sm" onMouseDown={keep} onClick={() => play(0.75)}>
            <Turtle aria-hidden /> Wolniej
          </button>
        </>
      ) : (
        <span className="nb-dt-soon">
          <Volume2 size={16} aria-hidden /> Nagranie wkrótce
        </span>
      )}
    </div>
  );
}

/* ── рядок блоків ────────────────────────────────────────────────────────── */

/** Ширина — лише «коротке / довге», точної довжини слова не видає */
const width = (t: DictToken, typed: string) => {
  const n = t.core.length;
  return `max(${n <= 3 ? 3.8 : n <= 6 ? 5.4 : n <= 10 ? 7.6 : 10}em, ${typed.length + 3}ch)`;
};

function Line({
  id,
  tokens,
  st,
  reveal,
  onType,
  onCheck,
  onFocus,
}: {
  id: string;
  tokens: DictToken[];
  st: State;
  /** pamiec: слова на кілька секунд видно просто в блоках */
  reveal?: boolean;
  onType: (changes: Record<string, string>) => void;
  onCheck: () => void;
  onFocus: (on: boolean, digits: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const open = tokens.map((t, i) => i).filter((i) => tokens[i].gap && !['ok', 'peek'].includes(st.s[`${id}:${i}`]));
  const focus = (i: number | undefined) => {
    if (i == null) return;
    const el = ref.current?.querySelector<HTMLInputElement>(`input[data-i="${i}"]`);
    el?.focus();
    el?.select();
  };
  const after = (i: number) => open.find((x) => x > i);

  /** Пробіл (або вставлений текст) переносить у наступний блок */
  const type = (i: number, raw: string) => {
    const parts = raw.split(/\s+/);
    if (parts.length === 1) {
      onType({ [`${id}:${i}`]: raw });
      const digits = /^\d+$/.test(tokens[i].core);
      if (digits && /^\d+$/.test(raw) && raw.length === tokens[i].core.length) focus(after(i));
      return;
    }
    const words = parts.filter(Boolean);
    const ahead = open.filter((x) => x >= i);
    const changes: Record<string, string> = { [`${id}:${i}`]: words[0] ?? '' };
    words.slice(0, ahead.length).forEach((w, n) => (changes[`${id}:${ahead[n]}`] = w));
    onType(changes);
    if (words.length) focus(ahead[Math.min(raw.endsWith(' ') ? words.length : words.length - 1, ahead.length - 1)]);
  };

  const onKey = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!e.currentTarget.value.trim()) return;
      const empty = open.find((x) => x !== i && !(st.w[`${id}:${x}`] ?? '').trim());
      if (empty != null) focus(empty);
      else onCheck();
    } else if (e.key === 'Backspace' && !e.currentTarget.value) {
      const prev = [...open].reverse().find((x) => x < i);
      if (prev != null) {
        e.preventDefault();
        const el = ref.current?.querySelector<HTMLInputElement>(`input[data-i="${prev}"]`);
        el?.focus();
        el?.setSelectionRange(el.value.length, el.value.length);
      }
    }
  };

  return (
    <div className="nb-dt-line" ref={ref} data-line={id}>
      {tokens.map((t, i) => {
        const k = `${id}:${i}`;
        const s = st.s[k];
        const v = st.w[k] ?? '';
        const digits = /^\d+$/.test(t.core);
        return (
          <span key={i} className="nb-dt-word">
            {t.pre}
            {!t.gap ? (
              t.core
            ) : s === 'ok' || s === 'peek' ? (
              <span className={`nb-dt ${s}`}>{t.core}</span>
            ) : reveal ? (
              <span className="nb-dt show" style={{ minWidth: width(t, '') }}>{t.core}</span>
            ) : (
              <input
                className={`nb-dt${s === 'no' ? ' no' : ''}`}
                style={{ width: width(t, v) }}
                value={v}
                data-i={i}
                aria-label={`Słowo ${i + 1}`}
                aria-invalid={s === 'no' || undefined}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                data-gramm="false"
                inputMode={digits ? 'numeric' : 'text'}
                enterKeyHint={after(i) != null ? 'next' : 'done'}
                onFocus={() => onFocus(true, /^\d/.test(t.core))}
                onBlur={() => onFocus(false, false)}
                onChange={(e) => type(i, e.target.value)}
                onKeyDown={onKey(i)}
              />
            )}
            {t.post}
          </span>
        );
      })}
    </div>
  );
}

/* ── вправа ──────────────────────────────────────────────────────────────── */

export function Dictation({ data, block }: { data: DictData; block: DictBlock }) {
  const scope = `pisanie-${block.block_id}`;
  const { value: st, setValue, ready } = usePersistentState<State>(scope, EMPTY);
  const [focus, setFocus] = useState<{ id: string; digits: boolean } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const mode = block.mode;
  const items = mode === 'bledy' ? Object.values(st.l) : block.items;
  const tokens = useMemo(() => new Map(items.map((it) => [it.id, dictTokens(it.text)])), [items]);
  const srcOf = (it: DictItem) => {
    if (!data.audio_base || !it.a) return null;
    return it.a.startsWith('/') ? it.a : `${data.audio_base}/audio/${it.a}.mp3`;
  };

  /* «Moje błędy»: слова з помилками з усіх уроків письма — цей браузер + сервер (інший пристрій) */
  const collected = useRef(false);
  useEffect(() => {
    if (mode !== 'bledy' || !ready || collected.current || isSpectator()) return;
    collected.current = true;
    let dead = false;
    void (async () => {
      const found = await collectMisses();
      if (dead) return;
      setValue((v) => {
        const list: Record<string, DictItem> = {};
        for (const [key, m] of Object.entries(found)) {
          if (m.t <= (v.g[key] ?? 0)) continue;
          // кілька помилок в одному реченні — один пункт
          const id = key.replace(/\/\d+$/, '');
          const words = (list[id]?.text ?? plainDict(m.text)).split(/\s+/);
          words[m.i] = words[m.i].replace(/^([„"«(]*)(.*?)([.,!?;:…”"»)]*)$/, '$1[$2]$3');
          list[id] = { id, text: words.join(' '), label: m.label, a: m.audio };
        }
        const keep = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => list[k.replace(/:\d+$/, '')]));
        const s = Object.fromEntries(Object.entries(keep(v.s)).filter(([, x]) => x === 'no'));
        return { ...v, l: list, w: keep(v.w), s };
      });
    })();
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, ready]);

  const gaps = (it: DictItem) => tokens.get(it.id)!.map((t, i) => ({ t, i, k: `${it.id}:${i}` })).filter((x) => x.t.gap);
  const closed = (it: DictItem) =>
    mode === 'pulapki' ? st.s[it.id] === 'ok' : gaps(it).every((x) => st.s[x.k] === 'ok' || st.s[x.k] === 'peek');

  const missOf = (it: DictItem, i: number): Miss => ({
    t: Date.now(),
    text: plainDict(it.text),
    i,
    label: it.label ?? (it.hole ? it.hole.replace('_', '…') : undefined),
    audio: it.a ? `/audio/${data.lesson_id}/audio/${it.a}.mp3` : undefined,
  });
  const missKey = (it: DictItem, i: number) => `${data.lesson_id}/${block.block_id}/${it.id}/${i}`;

  const track = (it: DictItem, answer: string, expected: string, correct: boolean) =>
    trackAttempt({
      blockId: block.block_id,
      itemId: `${block.block_id}:${it.id}`,
      itemType: `dyktando-${mode}`,
      grammarPoint: 'pisownia',
      prompt: it.label ?? block.title,
      answer,
      expected,
      correct,
    });

  const goNext = (it: DictItem) => {
    const next = [...items.slice(items.indexOf(it) + 1), ...items].find((x) => x !== it && !closed(x));
    if (!next) return;
    // наступне поле з'явиться після перемальовування
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = root.current?.querySelector<HTMLElement>(`[data-item="${CSS.escape(next.id)}"]`);
        el?.querySelector<HTMLElement>('input, [data-role="show"]')?.focus({ preventScroll: true });
        el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      })
    );
  };

  const typed = (it: DictItem) =>
    tokens.get(it.id)!.map((t, i) => (t.gap ? st.w[`${it.id}:${i}`] || '…' : t.core)).join(' ');

  const check = (it: DictItem) => {
    const s = { ...st.s };
    const m = { ...st.m };
    const g = { ...st.g };
    let firstWrong: number | null = null;
    for (const { t, i, k } of gaps(it)) {
      if (s[k] === 'ok' || s[k] === 'peek') continue;
      if (sameDictWord(st.w[k] ?? '', t.core)) {
        s[k] = 'ok';
        if (mode === 'bledy') g[`${it.id}/${i}`] = Date.now();
      } else {
        s[k] = 'no';
        firstWrong ??= i;
        if (mode !== 'bledy') m[missKey(it, i)] = missOf(it, i);
      }
    }
    setValue((v) => ({ ...v, s, m, g }));
    track(it, typed(it), plainDict(it.text), firstWrong == null);
    if (firstWrong == null) goNext(it);
    else {
      const at = firstWrong;
      requestAnimationFrame(() => {
        const el = root.current?.querySelector<HTMLInputElement>(`[data-item="${CSS.escape(it.id)}"] input[data-i="${at}"]`);
        el?.focus();
        el?.select();
      });
    }
  };

  const peek = (it: DictItem) => {
    const s = { ...st.s };
    const m = { ...st.m };
    for (const { i, k } of gaps(it)) {
      if (s[k] === 'ok' || s[k] === 'peek') continue;
      s[k] = 'peek';
      if (mode !== 'bledy') m[missKey(it, i)] = missOf(it, i);
    }
    setValue((v) => ({ ...v, s, m }));
    track(it, '(podejrzane)', plainDict(it.text), false);
    goNext(it);
  };

  const type = (changes: Record<string, string>) =>
    setValue((v) => {
      const s = { ...v.s };
      for (const k of Object.keys(changes)) delete s[k];
      return { ...v, w: { ...v.w, ...changes }, s };
    });

  /** Рядок блоків із кнопками. `head` — те, що над ним (запис, підпис, «покажи ще раз») */
  const writing = (it: DictItem, head: ReactNode, timer?: ReactNode) => {
    const open = gaps(it).filter((x) => st.s[x.k] !== 'ok' && st.s[x.k] !== 'peek');
    const full = open.length > 0 && open.every((x) => (st.w[x.k] ?? '').trim());
    // після перевірки «Sprawdź» знову з'являється, щойно виправлено хоч один червоний блок
    const touched = open.some((x) => st.s[x.k] !== 'no');
    return (
      <>
        {head}
        <Line
          id={it.id}
          tokens={tokens.get(it.id)!}
          st={st}
          reveal={!!timer}
          onType={type}
          onCheck={() => check(it)}
          onFocus={(on, digits) => setFocus((f) => (on ? { id: it.id, digits } : f?.id === it.id ? null : f))}
        />
        {timer}
        {open.length && !timer ? (
          <div className="nb-dt-actions">
            {full && touched ? (
              <button type="button" className="nb-btn sm nb-appear" data-role="check" onMouseDown={(e) => e.preventDefault()} onClick={() => check(it)}>
                Sprawdź
              </button>
            ) : null}
            <PeekButton onPeek={() => peek(it)} />
          </div>
        ) : null}
        {focus?.id === it.id && !focus.digits && open.length ? <PolishKeys /> : null}
      </>
    );
  };

  const panel = (it: DictItem, n: number, body: ReactNode) => {
    const done = closed(it);
    const wrong = !done && gaps(it).some((x) => st.s[x.k] === 'no');
    return (
      <div key={it.id} className={`nb-panel nb-item${done ? ' is-ok' : wrong ? ' is-no' : ''}`} data-item={it.id} data-item-id={`${block.block_id}:${it.id}`} data-state={done ? 'correct' : wrong ? 'wrong' : 'pending'}>
        <span className="nb-item-num" aria-hidden>
          {done ? <Check strokeWidth={3} /> : n + 1}
        </span>
        <div style={{ minWidth: 0 }}>{body}</div>
      </div>
    );
  };

  const player = (it: DictItem) => <Player src={srcOf(it)} label={it.label} />;
  const picture = (it: DictItem) =>
    it.anim && data.asset_base ? <Anim base={data.asset_base} slug={it.anim} className={`nb-dt-pic${it.anim.startsWith('img:') ? ' still' : ''}`} /> : null;
  let body: ReactNode;

  if (mode === 'pulapki') {
    body = (
      <div className="nb-dt-grid">
        {items.map((it, n) => {
          const ok = st.s[it.id] === 'ok';
          const [a, b] = (it.hole ?? '_').split('_');
          return panel(
            it,
            n,
            <>
              {picture(it)}
              {player(it)}
              <p className="nb-dt-hole">
                {a}
                <span className={ok ? 'ok' : undefined}>{ok ? it.answer : '\u00a0'}</span>
                {b}
              </p>
              <div className="nb-dt-opts">
                {(it.options ?? []).map((o) => {
                  const no = st.s[`${it.id}=${o}`] === 'no';
                  return (
                    <button
                      key={o}
                      type="button"
                      className={`nb-chip${ok && o === it.answer ? ' ok' : no ? ' no' : ''}`}
                      disabled={ok || no}
                      onClick={() => {
                        const good = o === it.answer;
                        setValue((v) => ({
                          ...v,
                          s: { ...v.s, [good ? it.id : `${it.id}=${o}`]: good ? 'ok' : 'no' },
                          m: good ? v.m : { ...v.m, [missKey(it, 0)]: missOf(it, 0) },
                        }));
                        track(it, o, it.answer ?? '', good);
                      }}
                    >
                      {o}
                    </button>
                  );
                })}
              </div>
            </>
          );
        })}
      </div>
    );
  } else if (mode === 'historia') {
    const cur = items.findIndex((it) => !closed(it));
    const done = cur < 0 ? items : items.slice(0, cur);
    body = (
      <div className={`nb-panel${cur < 0 ? ' is-ok' : ''}`}>
        {block.story ? <p className="nb-dt-story">{block.story}</p> : null}
        {done.length ? (
          <p className="nb-dt-done">
            {done.map((it) =>
              tokens.get(it.id)!.map((t, i) => (
                <span key={`${it.id}:${i}`}>
                  {t.pre}
                  {st.s[`${it.id}:${i}`] === 'peek' ? <mark>{t.core}</mark> : t.core}
                  {t.post}{' '}
                </span>
              ))
            )}
          </p>
        ) : null}
        {cur >= 0 ? (
          <div key={items[cur].id} data-item={items[cur].id} data-item-id={`${block.block_id}:${items[cur].id}`} data-state="pending">
            {writing(items[cur], <Player src={srcOf(items[cur])} label={`Zdanie ${cur + 1} z ${items.length}`} />)}
          </div>
        ) : null}
      </div>
    );
  } else if (mode === 'pamiec') {
    const sec = block.seconds ?? 5;
    body = items.map((it, n) => {
      const on = flash === it.id;
      const head = (
        <div className="nb-dt-play">
          {player(it)}
          {!closed(it) ? (
            <button type="button" className="nb-btn sm" data-role="show" disabled={on} onClick={() => setFlash(it.id)}>
              <Eye aria-hidden /> Pokaż na {sec} {sec < 5 ? 'sekundy' : 'sekund'}
            </button>
          ) : null}
        </div>
      );
      const timer = on ? (
        <Timer
          seconds={sec}
          onEnd={() => {
            setFlash(null);
            requestAnimationFrame(() => root.current?.querySelector<HTMLInputElement>(`[data-item="${CSS.escape(it.id)}"] input`)?.focus());
          }}
        />
      ) : undefined;
      return panel(it, n, writing(it, head, timer));
    });
  } else if (mode === 'bledy' && !items.length) {
    body = (
      <div className="nb-panel">
        <p className="nb-dt-empty">Na razie nie ma tu żadnych słów. Każde słowo, w którym zrobisz błąd, wróci do tego dyktanda.</p>
      </div>
    );
  } else {
    const list = items.map((it, n) => panel(it, n, writing(it, <>{picture(it)}{player(it)}</>)));
    body = mode === 'slowo' ? <div className="nb-dt-grid">{list}</div> : list;
  }

  const allDone = items.length > 0 && items.every(closed);
  return (
    <div ref={root} data-block-id={block.block_id}>
      <div className={mode === 'slowo' || mode === 'pulapki' ? undefined : 'nb-list'}>{body}</div>
      {allDone && mode === 'bledy' ? <Feedback kind="ok">Wszystkie słowa sprawdzone.</Feedback> : null}
      {mode !== 'bledy' ? (
        <div className="nb-nav">
          <span />
          <div className="nb-nav-mid">
            {/* помилки (m) лишаються: вони живуть у «Moje błędy» */}
            <ResetControl onResetAll={() => setValue((v) => ({ ...EMPTY, m: v.m }))} />
          </div>
          <span />
        </div>
      ) : null}
    </div>
  );
}

function Timer({ seconds, onEnd }: { seconds: number; onEnd: () => void }) {
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    const t = window.setTimeout(() => end.current(), seconds * 1000);
    return () => window.clearTimeout(t);
  }, [seconds]);
  return (
    <div className="nb-dt-timer" aria-hidden>
      <i style={{ animationDuration: `${seconds}s` }} />
    </div>
  );
}

const WINDOW_RE = /^\/embed\/pl-pisanie-[a-z0-9-]+\/pisanie(\?|$)/;

async function collectMisses(): Promise<Record<string, Miss>> {
  const out: Record<string, Miss> = {};
  const add = (d: unknown) => {
    for (const [k, m] of Object.entries((d as Partial<State> | null)?.m ?? {})) if (!out[k] || out[k].t < m.t) out[k] = m;
  };
  // scope той самий у різних уроках, тому кожне вікно читаємо окремо
  const seen = new Set<string>();
  readAllProgress((p) => {
    if (WINDOW_RE.test(p)) seen.add(p);
    return false;
  });
  for (const p of seen) Object.values(readAllProgress((x) => x === p)).forEach(add);
  try {
    const token = await getAccessToken();
    if (token) {
      const r = await fetch('/api/embed/state?writing=1', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      if (r.ok) ((await r.json()) as { rows?: { d: unknown }[] }).rows?.forEach((x) => add(x.d));
    }
  } catch {
    /* без сервера — лише помилки цього браузера */
  }
  return out;
}
