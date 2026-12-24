import { normalizeAnswer } from './answer-match';

/**
 * «Popraw zdanie»: the student clicks the wrong word and corrects only it (Юра, 24.12.2026).
 * Pure helpers: which levels work this way, sentence → words, words + edits → sentence.
 */

/** A word with its punctuation split off, so fixing «kinie,» doesn't lose the comma. */
export type FixToken = { pre: string; core: string; post: string };
/** token index → what the student typed instead («» = the word is removed) */
export type FixEdits = Record<string, string>;

const FIX_RE = /błąd|błęd|popraw|pułapk|ошибк/i;

/** Error-correction levels only; «przepisz w czasie przeszłym» and the like stay a text field. */
export const isFixText = (...texts: (string | undefined)[]) => texts.some((t) => FIX_RE.test(t ?? ''));

/** «Napisz całe zdanie poprawnie» would contradict the click-a-word task. */
export function fixInstruction(s: string): string {
  const out = s.replace(
    /(?:Napisz|Popraw)\s+(?:(?:poprawnie|dobrze|całe|poprawne|zdanie|pytanie|nagłówek|je)[\s.]*)+(?=$|[A-ZĄĆĘŁŃÓŚŹŻ])|Напиши предложение правильно\.?/gu,
    (m) => (m.startsWith('Напиши') ? 'Нажми на слово с ошибкой и исправь его. ' : 'Kliknij błędne słowo i popraw je. ')
  );
  return out.trim();
}

export function fixTokens(sentence: string): FixToken[] {
  return sentence
    .trim()
    .split(/\s+/)
    .map((w) => {
      const m = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}\p{M}]*)$/u.exec(w);
      return m && m[2] ? { pre: m[1], core: m[2], post: m[3] } : { pre: w, core: '', post: '' };
    });
}

/** «… (do hydraulika)», «Ja (Marta) …» is a note for the student, not a part of the sentence, unless the answer has it too. */
export function splitNote(prompt: string, expected: string): { sentence: string; note: string } {
  const text = prompt.trim();
  if (expected.includes('(')) return { sentence: text, note: '' };
  const notes = text.match(/\([^()]*\)/g) ?? [];
  const sentence = text.replace(/\s*\([^()]*\)/g, '').trim();
  return sentence ? { sentence, note: notes.join(' ') } : { sentence: text, note: '' };
}

export function joinFix(tokens: FixToken[], edits: FixEdits): string {
  let out = '';
  tokens.forEach((t, i) => {
    const typed = edits[i];
    const core = (typed ?? t.core).trim();
    if (typed !== undefined && !core) {
      // removed word: its punctuation stays with the previous word
      if (t.post && out && !/[.,!?;:…]$/.test(out)) out += t.post;
      return;
    }
    // the student typed the punctuation too → don't double it
    const post = typed !== undefined && /[.,!?;:…]$/.test(core) ? '' : t.post;
    out += `${out ? ' ' : ''}${t.pre}${core}${post}`;
  });
  return out;
}

const bare = (s: string, keepCase = false) =>
  normalizeAnswer(s, keepCase)
    .replace(/[.,!?;:…()]+/g, ' ')
    .replace(/(^|\s)-+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Share of common words (longest common subsequence), 0…1. */
function similarity(a: string[], b: string[]) {
  let row = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const next = [0];
    b.forEach((y, j) => next.push(x === y ? row[j] + 1 : Math.max(row[j + 1], next[j])));
    row = next;
  }
  return (2 * row[b.length]) / (a.length + b.length || 1);
}

/** False when nearly the whole sentence changes, or only punctuation does: typing it is simpler then. */
export function canFixByWord(sentence: string, expected: string): boolean {
  const a = bare(sentence);
  const b = bare(expected);
  if (a === b && normalizeAnswer(sentence, true) !== normalizeAnswer(expected, true)) {
    return bare(sentence, true) !== bare(expected, true);
  }
  return similarity(a.split(' '), b.split(' ')) >= 0.3;
}

/**
 * Commas are not what these items test, and a clicked word can't always move them:
 * the same words with different punctuation count as the accepted answer.
 */
export function alignPunctuation(given: string, answers: string[], keepCase = false): string {
  return answers.find((a) => bare(a, keepCase) === bare(given, keepCase)) ?? given;
}

/** Words of `text` that are not in `from` — highlighted once the item is closed. */
export function changedWords(from: string, text: string): { word: string; changed: boolean }[] {
  const a = from.trim().split(/\s+/).map((w) => bare(w));
  const words = text.trim().split(/\s+/);
  const b = words.map((w) => bare(w));
  const n = a.length;
  const m = b.length;
  const t = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const keep = new Set<number>();
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[i] === b[j]) {
      keep.add(j);
      i++;
      j++;
    } else if (t[i + 1][j] >= t[i][j + 1]) i++;
    else j++;
  }
  return words.map((word, j) => ({ word, changed: !keep.has(j) }));
}
