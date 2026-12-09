import 'server-only';
import { getOpenAIClient } from '@/lib/openai';
import { loadPage } from '@/lib/pages/pages';
import { wordCount } from '@/lib/mock-exam/core';
import { STATE_LONG, STATE_SHORT, TELC, gradePart, type Correction, type CriterionGrade } from '@/lib/mock-exam/writing-grade';

/**
 * AI-перевірка будь-якого письмового завдання в лекціях і домашках «як на іспиті» (Юра, 09.12.2026).
 * Критерії ті самі, що в пробних іспитах (`mock-exam/writing-grade.ts`):
 *  - telc-уроки (`pl-telc-…`) — 4 критерії telc по 0–5;
 *  - решта — державний іспит на рівні уроку: коротка форма (≤ 60 слів або A1/A2 без ліміту) — 10 б., довга — 20 б.
 * Поріг «zdane» — 60 %, як у державному іспиті. Оцінка орієнтовна, остаточно оцінює викладач.
 */

export type WritingCheck = {
  kind: 'telc' | 'state';
  level: string;
  form: 'short' | 'long' | 'telc';
  points: number;
  max: number;
  pct: number;
  pass: boolean;
  words: number;
  target: { min?: number; max?: number } | null;
  criteria: CriterionGrade[];
  comment: string;
  corrections: Correction[];
  improved?: string;
  model: string;
  graded_at: string;
};

export function levelOf(lessonId: string): string {
  const fromPage = loadPage(lessonId)?.meta.level;
  if (fromPage && /^[ABC][0-2]/i.test(fromPage)) return fromPage.slice(0, 2).toUpperCase();
  const m = /-(a0|a1|a2|b1|b2|c1)-/i.exec(`-${lessonId}-`);
  if (m) return m[1].toUpperCase() === 'A0' ? 'A1' : m[1].toUpperCase();
  return 'B1';
}

/** «80–100 słów», «ok. 120 słów», «do 50 słów», «min. 100 słów» → межі */
export function targetWords(prompt: string): { min?: number; max?: number } | null {
  const s = prompt.replace(/\s+/g, ' ');
  let m = /(\d{2,3})\s*[–—-]\s*(\d{2,3})\s*(?:słów|słowa|wyrazów|слів|слова)/i.exec(s);
  if (m) return { min: +m[1], max: +m[2] };
  m = /(?:do|maks\.?|maksymalnie|не більше)\s*(\d{2,3})\s*(?:słów|wyrazów|слів)/i.exec(s);
  if (m) return { max: +m[1] };
  m = /(?:min\.?|minimum|co najmniej|щонайменше)\s*(\d{2,3})\s*(?:słów|wyrazów|слів)/i.exec(s);
  if (m) return { min: +m[1] };
  m = /(?:ok\.?|około|приблизно)?\s*(\d{2,3})\s*(?:słów|wyrazów|слів)/i.exec(s);
  if (m) return { min: Math.round(+m[1] * 0.9), max: Math.round(+m[1] * 1.1) };
  return null;
}

export async function checkWriting(opts: { lessonId: string; prompt: string; text: string; locale: string }): Promise<WritingCheck | null> {
  if (!getOpenAIClient()) return null;
  const telc = /^pl-telc-/.test(opts.lessonId);
  const level = telc ? 'B1' : levelOf(opts.lessonId);
  const target = targetWords(opts.prompt);
  const words = wordCount(opts.text);
  const ref = target?.max ?? target?.min;
  const short = !telc && (ref != null ? ref <= 60 : level.startsWith('A') || words < 70);
  const criteria = telc ? TELC : short ? STATE_SHORT : STATE_LONG;
  const g = await gradePart({
    examKind: telc ? 'telc' : 'lesson',
    level,
    criteria,
    prompt: opts.prompt,
    text: opts.text,
    target: ref,
    locale: opts.locale,
  });
  if (!g) return null;
  const points = g.criteria.reduce((n, c) => n + c.points, 0);
  const max = criteria.reduce((n, c) => n + c.max, 0);
  const pct = max ? Math.round((points / max) * 100) : 0;
  return {
    kind: telc ? 'telc' : 'state',
    level,
    form: telc ? 'telc' : short ? 'short' : 'long',
    points,
    max,
    pct,
    pass: pct >= 60,
    words,
    target,
    criteria: g.criteria,
    comment: g.comment,
    corrections: g.corrections,
    improved: g.improved,
    model: 'gpt-4o',
    graded_at: new Date().toISOString(),
  };
}
