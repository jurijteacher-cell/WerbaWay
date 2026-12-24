import { normalizeAnswer } from './answer-match';

/**
 * «Popraw zdanie»: the student clicks the wrong word and corrects only it (Юра, 24.12.2026).
 * Pure helpers: which levels work this way, sentence → words, words + edits → sentence.
 */

/** A word with its punctuation split off, so fixing «kinie,» doesn't lose the comma. */
export type FixToken = { pre: string; core: string; post: string };
/** token index → what the student typed instead («» = the word is removed); «+i» → a word added before token i */
export type FixEdits = Record<string, string>;

const FIX_RE = /błąd|błęd|popraw|pułapk|ошибк/i;

/** Error-correction levels only; «przepisz w czasie przeszłym» and the like stay a text field. */
export const isFixText = (...texts: (string | undefined)[]) => texts.some((t) => FIX_RE.test(t ?? ''));

/** «Napisz całe zdanie poprawnie» would contradict the click-a-word task. */
export function fixInstruction(s: string): string {
  const out = s
    .replace(/Напиши (?:все |ціле )?речення правильно\.?/gu, 'Натисни на слово з помилкою і виправ його.')
    .replace(
    /(?:Napisz|Popraw)\s+(?:(?:poprawnie|dobrze|całe|poprawne|zdanie|pytanie|nagłówek|je)[\s.]*)+(?=$|[A-ZĄĆĘŁŃÓŚŹŻ])|Напиши предложение правильно\.?/gu,
    (m) => (m.startsWith('Напиши') ? 'Нажми на слово с ошибкой и исправь его. ' : 'Kliknij błędne słowo i popraw je. ')
  );
  return out.trim();
}

/** Same for «zmień / dodaj»: the sentence is already there, so «Napisz całe zdanie» goes away. */
export function editInstruction(s: string): string {
  const out = s
    .replace(/(^|[.!?)]\s+)(?:Napisz|Zapisz) (?:całe|nowe|pełne) zdanie\.\s*/gu, '$1')
    .replace(/(^|[.!?)]\s+)Напиши (?:все|ціле|повне|всё|целое|полное) (?:речення|предложение)\.\s*/gu, '$1')
    .replace(/\s+[йі]\s+напиши (?:все|ціле) речення/gu, '')
    .trim();
  return out || s;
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
  const added = (i: number) => {
    const word = edits[`+${i}`]?.trim();
    if (word) out += `${out ? ' ' : ''}${word}`;
  };
  tokens.forEach((t, i) => {
    added(i);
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
  added(tokens.length);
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

const plain = (w: string) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');

/** The same word, maybe in another form: «mój / moja», «tramwaj / tramwajem», «czytam / przeczytałam». */
function sameWord(x: string, y: string): boolean {
  if (x === y) return true;
  const a = plain(x);
  const b = plain(y);
  const need = Math.max(2, Math.ceil(Math.min(a.length, b.length) / 2));
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  if (n >= need) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.length >= 5 && long.includes(short.slice(0, Math.max(4, need)));
}

/** «Zmień / dodaj»: one ready sentence that becomes the answer by changing or adding words. */
function editScore(prompt: string, expected: string): number {
  const { sentence } = splitNote(prompt, expected);
  if (!expected || !sentence || !/[.!?]$/.test(sentence) || /[/→=:_…·]|\.\.\./.test(sentence) || /[.!?]\s+\S/.test(sentence)) return 0;
  if (sentence.endsWith('?') !== expected.trim().endsWith('?')) return 0;
  const a = bare(sentence).split(' ');
  const b = bare(expected).split(' ');
  if (a.length < 2 || a.join(' ') === b.join(' ')) return 0;
  let row = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const next = [0];
    b.forEach((y, j) => next.push(sameWord(x, y) ? row[j] + 1 : Math.max(row[j + 1], next[j])));
    row = next;
  }
  return (2 * row[b.length]) / (a.length + b.length);
}

type EditItem = { prompt?: string; answer?: unknown; answer_hint?: unknown };
const expectedOf = (it: EditItem) => String(it.answer_hint ?? it.answer ?? '');

export const canEditByWord = (it: EditItem, min = 0.5) => editScore(it.prompt ?? '', expectedOf(it)) >= min;

/** Whole block by its majority, so one block doesn't mix tiles and text fields without need. Comma drills are typed. */
export function isEditBlock(l: { instruction?: string; name?: string; letter_case?: string; items: EditItem[] }): boolean {
  if (l.letter_case === 'strict' || /przecin/i.test(`${l.instruction ?? ''} ${l.name ?? ''}`)) return false;
  return l.items.length > 0 && l.items.filter((it) => canEditByWord(it)).length * 2 > l.items.length;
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
