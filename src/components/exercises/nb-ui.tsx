'use client';

/**
 * Shared building blocks of the exercise UI v2 (embed-only: nb-* classes / --nb-* vars).
 * See docs/STYLE_NOTEBOOK.md «UI v2».
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowRight,
  Check,
  CornerDownLeft,
  Eye,
  History,
  Lightbulb,
  MousePointerClick,
  PartyPopper,
  RotateCcw,
  X,
} from 'lucide-react';
import { normalizeAnswer, stripDiacritics } from '@/lib/answer-match';

/* ── feedback line under an item ───────────────────────────────────────────── */
export function Feedback({
  kind,
  children,
  action,
}: {
  kind: 'ok' | 'no' | 'hint' | 'info';
  children: ReactNode;
  action?: ReactNode;
}) {
  const Icon = kind === 'ok' ? Check : kind === 'no' ? X : Lightbulb;
  return (
    <div className={`nb-fb ${kind}`} role={kind === 'no' ? 'alert' : 'status'} data-role="explanation">
      <Icon aria-hidden strokeWidth={2.4} />
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
      {action}
    </div>
  );
}

/* ── «Podejrzyj»: the student asks for the answer instead of a hint ─────────────
   Every checkable item has it (Yura, 15.12.2026): no explanations after a wrong try,
   the student peeks when stuck; a peeked item counts as not solved. */
export function PeekButton({ onPeek, label }: { onPeek: () => void; label?: string }) {
  return (
    <button
      type="button"
      className="nb-btn ghost sm nb-peek"
      data-role="peek"
      // keep focus on the field: the button must not unmount the Polish keys under the cursor
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPeek}
    >
      <Eye aria-hidden /> {label ?? 'Podejrzyj'}
    </button>
  );
}

/* ── progress bar ──────────────────────────────────────────────────────────── */
export function Progress({ done, total, label = 'poprawnie' }: { done: number; total: number; label?: string }) {
  if (!total) return null;
  const pct = Math.round((done / total) * 100);
  return (
    <div className="nb-progress" aria-label={`${done} / ${total} ${label}`}>
      <div className="nb-progress-track">
        <div className="nb-progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <span>
        <b>{done}</b> / {total} {label}
      </span>
    </div>
  );
}

/* ── «level complete» banner with a small confetti burst ──────────────────── */
const CONFETTI = ['#e4d9ff', '#4cc49a', '#2f9fe0', '#e88aa2', '#8f6ce8', '#0f7a55'];

export function LevelDone({
  title = 'Poziom zaliczony!',
  text,
  onNext,
  nextLabel = 'Następny poziom',
}: {
  title?: string;
  text?: string;
  onNext?: () => void;
  nextLabel?: string;
}) {
  // fixed pseudo-random spread so server/client markup match
  const bits = Array.from({ length: 18 }, (_, k) => {
    const a = (k / 18) * Math.PI * 2;
    const d = 60 + ((k * 37) % 70);
    return {
      k,
      x: `${Math.round(Math.cos(a) * d + 40)}px`,
      y: `${Math.round(Math.sin(a) * d * 0.7)}px`,
      r: `${(k * 53) % 360}deg`,
      c: CONFETTI[k % CONFETTI.length],
    };
  });
  return (
    <div className="nb-done" role="status">
      <div className="nb-confetti" aria-hidden>
        {bits.map((b) => (
          <i
            key={b.k}
            style={
              {
                background: b.c,
                '--x': b.x,
                '--y': b.y,
                '--r': b.r,
                '--k': b.k,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="nb-done-icon">
        <PartyPopper aria-hidden />
      </div>
      <div>
        <b>{title}</b>
        {text ? <span>{text}</span> : null}
      </div>
      {onNext ? (
        <button type="button" className="nb-btn success" onClick={onNext}>
          {nextLabel} <ArrowRight aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

/* ── «you're back where you stopped» ─────────────────────────────────────── */
export function RestoredNote({ show, onDismiss }: { show: boolean; onDismiss: () => void }) {
  useEffect(() => {
    if (!show) return;
    const t = window.setTimeout(onDismiss, 9000);
    return () => window.clearTimeout(t);
    // onDismiss is a fresh closure every render — the timer must not restart because of it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);
  if (!show) return null;
  return (
    <div className="nb-fb info nb-restored" role="status">
      <History aria-hidden strokeWidth={2.2} />
      <div style={{ flex: 1 }}>
        <b>Kontynuujesz od miejsca, w którym przerwano.</b> Odpowiedzi są zapisane w tej przeglądarce.
      </div>
      <button type="button" className="nb-btn link" onClick={onDismiss} aria-label="Zamknij">
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}

/* ── «start again» with an inline confirmation (no browser dialogs) ────────── */
export function ResetControl({
  onResetLevel,
  onResetAll,
  levelLabel = 'Ten poziom',
  allLabel = 'Wszystko',
  label = 'Zacznij od nowa',
  disabled,
}: {
  onResetLevel?: () => void;
  onResetAll: () => void;
  levelLabel?: string;
  allLabel?: string;
  label?: string;
  disabled?: boolean;
}) {
  const [ask, setAsk] = useState(false);
  if (!ask) {
    return (
      <button type="button" className="nb-btn ghost sm" disabled={disabled} onClick={() => setAsk(true)}>
        <RotateCcw aria-hidden /> {label}
      </button>
    );
  }
  const done = (fn: () => void) => () => {
    fn();
    setAsk(false);
  };
  return (
    <div className="nb-reset-ask" role="group" aria-label="Zacząć od nowa?">
      <span>Usunąć odpowiedzi i zacząć od nowa?</span>
      {onResetLevel ? (
        <button type="button" className="nb-btn sm" onClick={done(onResetLevel)}>
          {levelLabel}
        </button>
      ) : null}
      <button type="button" className={`nb-btn sm${onResetLevel ? ' ghost' : ''}`} onClick={done(onResetAll)}>
        {onResetLevel ? allLabel : 'Tak, od nowa'}
      </button>
      <button type="button" className="nb-btn link sm" onClick={() => setAsk(false)}>
        Anuluj
      </button>
    </div>
  );
}

/* ── keyboard key ──────────────────────────────────────────────────────────── */
export function Key({ children = 'Enter' }: { children?: ReactNode }) {
  return (
    <kbd className="nb-key">
      {children}
      {children === 'Enter' ? <CornerDownLeft aria-hidden /> : null}
    </kbd>
  );
}

/* ── «how it works» line under a level heading ────────────────────────────── */
export type TipKind = 'type' | 'type-long' | 'pick' | 'true-false' | 'match' | 'build' | 'write' | 'order' | 'fix' | 'edit' | 'complete' | 'complete-commas';

/** «✅ Prawda / ❌ Fałsz», the same mark in lessons and exams (Yura, 24.12.2026) */
export function TfLabel({ v }: { v: string }) {
  const yes = /^(prawda|tak|p|true)$/i.test(v.trim());
  const no = /^(fałsz|nie|f|false)$/i.test(v.trim());
  return (
    <>
      {yes || no ? <span aria-hidden>{yes ? '✅' : '❌'} </span> : null}
      {v}
    </>
  );
}

export function TaskTip({ kind }: { kind: TipKind }) {
  const kb = (() => {
    switch (kind) {
      case 'type':
        return (
          <>
            Wpisz odpowiedź i naciśnij <Key />. Dobrze? Kursor sam przejdzie do następnego zdania.
          </>
        );
      case 'type-long':
        return (
          <>
            Napisz zdanie i naciśnij <Key />. Nowa linia: <Key>Shift + Enter</Key>.
          </>
        );
      case 'fix':
        return (
          <>
            Kliknij błędne słowo, popraw je i naciśnij <Key />. Zbędne słowo usuń krzyżykiem ×, a strzałka ↩ je przywróci. Brakuje słowa? Dodaj je plusem +.
          </>
        );
      case 'edit':
        return (
          <>
            Kliknij słowo i zmień je. Nowe słowo przeciągnij do zdania albo kliknij plus +. Krzyżyk × usuwa, strzałka ↩ przywraca. Gotowe? Naciśnij <Key />.
          </>
        );
      case 'pick':
        return <>Kliknij właściwą odpowiedź. Sprawdzamy od razu.</>;
      case 'true-false':
        return <>Wybierz „Prawda” albo „Fałsz”. Sprawdzamy od razu.</>;
      case 'match':
        return <>Kliknij element po lewej, potem jego parę po prawej.</>;
      case 'complete':
        return (
          <>
            Dokończ zdanie: wpisz w luki to, czego brakuje, i naciśnij <Key />. W jednej luce może być kilka słów.
          </>
        );
      case 'complete-commas':
        return (
          <>
            Dokończ zdanie: wpisz w lukę słowo razem z przecinkiem, jeśli jest potrzebny, i naciśnij <Key />.
          </>
        );
      case 'build':
        return <>Klikaj słowa po kolei albo przeciągaj je. Gotowe zdanie też możesz poprawić: złap słowo i przesuń.</>;
      case 'write':
        return <>Napisz odpowiedź i wyślij ją nauczycielowi.</>;
      case 'order':
        return <>Kliknij zdanie, które było pierwsze, potem następne: numer sam wskoczy. Możesz też przeciągnąć numer na zdanie.</>;
    }
  })();
  const touch =
    kind === 'type'
      ? 'Wpisz odpowiedź i dotknij „Sprawdź” albo „Dalej” na klawiaturze.'
      : kind === 'type-long'
        ? 'Napisz zdanie i dotknij „Sprawdź”.'
        : kind === 'fix'
          ? 'Dotknij błędnego słowa, popraw je i dotknij „Sprawdź”. Brakuje słowa? Dodaj je plusem +.'
          : kind === 'complete'
            ? 'Dokończ zdanie: wpisz w luki to, czego brakuje. W jednej luce może być kilka słów.'
          : kind === 'complete-commas'
            ? 'Dokończ zdanie: wpisz w lukę słowo razem z przecinkiem, jeśli jest potrzebny.'
          : kind === 'edit'
            ? 'Dotknij słowa i zmień je. Nowe słowo dodaje plus +, krzyżyk × usuwa, strzałka ↩ przywraca. Gotowe? Dotknij „Sprawdź”.'
          : null;
  const Icon = kind === 'type' || kind.startsWith('complete') || kind === 'type-long' || kind === 'write' ? CornerDownLeft : MousePointerClick;
  return (
    <p className="nb-tip">
      <Icon aria-hidden />
      <span className={touch ? 'nb-only-kb' : undefined}>{kb}</span>
      {touch ? <span className="nb-only-touch">{touch}</span> : null}
    </p>
  );
}

/* ── several correct answers ───────────────────────────────────────────────── */
/** Other accepted answers worth showing after a correct one (no case/punctuation/diacritics-only twins). */
export function otherAnswers(given: string, expected: string, accept?: string[]): string[] {
  // internal punctuation too: "A, b" / "A — b" / "A. b" are the same answer for the student
  const twinKey = (s: string) =>
    stripDiacritics(s).replace(/[.,;:!?…-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const seen = new Set([twinKey(given)]);
  const out: string[] = [];
  for (const a of [expected, ...(accept ?? [])]) {
    const k = twinKey(a);
    if (!normalizeAnswer(a) || seen.has(k)) continue;
    seen.add(k);
    out.push(a);
  }
  return out.slice(0, 3);
}

export function AlsoCorrect({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="nb-fb info" role="status">
      <Check aria-hidden strokeWidth={2.4} />
      <div>
        Też poprawnie:{' '}
        {items.map((a, i) => (
          <span key={a}>
            {i ? ' · ' : ''}
            <span className="pl">{a}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ── Polish letters for students without a Polish keyboard ───────────────── */
const PL = ['ą', 'ć', 'ę', 'ł', 'ń', 'ó', 'ś', 'ź', 'ż'];
/** Russian-course lessons (lesson id `ru-…`, e.g. ru-a0): the student types Russian, so the bar
 *  offers the Russian letters missing on Ukrainian / Polish / English keyboards instead (Юра, 12.12.2026). */
const RU = ['ё', 'ъ', 'ы', 'э'];
const RU_LESSON = /\/(?:embed|learn|lesson|teacher)\/ru-/;
/** Georgian-course lessons (`ka-…`): the whole Mkhedruli alphabet (33 letters, no capitals → no ⇧). */
const KA = [...'აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ'];
const KA_LESSON = /\/(?:embed|learn|lesson|teacher)\/ka-/;

function useLetters() {
  const [lang, setLang] = useState<'pl' | 'ru' | 'ka'>('pl');
  useEffect(() => {
    const p = window.location.pathname;
    setLang(KA_LESSON.test(p) ? 'ka' : RU_LESSON.test(p) ? 'ru' : 'pl');
  }, []);
  if (lang === 'ka') return { letters: KA, label: 'ქართული ასოები', upperTitle: '', noCase: true };
  return lang === 'ru'
    ? { letters: RU, label: 'Русские буквы', upperTitle: 'Заглавные буквы', noCase: false }
    : { letters: PL, label: 'Polskie litery', upperTitle: 'Wielkie litery', noCase: false };
}

/** Inserts into the focused input/textarea; buttons don't steal focus (mousedown preventDefault). */
export function PolishKeys({ hint }: { hint?: ReactNode }) {
  const [upper, setUpper] = useState(false);
  const { letters, label, upperTitle, noCase } = useLetters();
  const insert = (ch: string) => {
    const el = document.activeElement;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = el.value.slice(0, start) + ch + el.value.slice(end);
    const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, next);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    requestAnimationFrame(() => el.setSelectionRange(start + ch.length, start + ch.length));
  };
  return (
    <div className="nb-keys" aria-label={label}>
      {hint ? <span className="nb-keys-hint nb-only-kb">{hint}</span> : null}
      {letters.map((c) => {
        const ch = upper && !noCase ? c.toUpperCase() : c;
        return (
          <button key={c} type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(ch)}>
            {ch}
          </button>
        );
      })}
      {noCase ? null : (
        <button
          type="button"
          className="shift"
          tabIndex={-1}
          aria-pressed={upper}
          title={upperTitle}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setUpper((u) => !u)}
        >
          ⇧
        </button>
      )}
    </div>
  );
}

/* ── split a sentence on its gap (___ / ____ / … ) ─────────────────────────── */
export function splitGap(text: string): { before: string; after: string } | null {
  const m = text.match(/_{2,}|…{2,}|\.{4,}/);
  if (!m || m.index == null) return null;
  return { before: text.slice(0, m.index), after: text.slice(m.index + m[0].length) };
}

/** Width for an inline gap so the expected answer fits without revealing it exactly. */
export function gapWidth(expected: string) {
  // bucketed, so the width hints at «short / long» without giving the exact length away
  const n = expected.length;
  return n <= 6 ? '6.5em' : n <= 11 ? '9em' : n <= 18 ? '12.5em' : '16em';
}
