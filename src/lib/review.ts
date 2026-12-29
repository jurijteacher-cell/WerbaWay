import { dayKey } from '@/lib/analytics';

/**
 * Повторення на сьогодні (дашборд): слова з колод учня й речення, де він помилився.
 * «Знаю» відсуває картку далі (STEPS, днів), «Ще вчу» повертає завтра.
 */
export const STEPS = [1, 3, 7, 16, 35, 70];
export const DAILY_WORDS = 7;
export const DAILY_MISTAKES = 3;

export type ReviewWord = { kind: 'word'; key: string; term: string; tr: string; ex: string; from: string };
export type ReviewMistake = { kind: 'mistake'; key: string; prompt: string; options: string[]; right: number; date: string };
export type ReviewCard = ReviewWord | ReviewMistake;
export type ReviewRow = { key: string; box: number; due_at: string; reviewed_at: string };

export const REVIEW_KEY = /^(w:[a-z0-9][a-z0-9-]*:[^\s]{1,40}|m:[a-z0-9][a-z0-9-]*\|[a-z-]{2,20}\|[^\s|]{1,90})$/;

export function nextReview(box: number | null, ok: boolean, now = new Date()): { box: number; due_at: string } {
  const next = ok ? Math.min((box ?? 0) + 1, STEPS.length) : 0;
  const days = ok ? STEPS[next - 1] : 1;
  return { box: next, due_at: new Date(now.getTime() + days * 86400000).toISOString() };
}

export const isDue = (r: ReviewRow, now = new Date()) => dayKey(r.due_at) <= dayKey(now);

export type MistakeRow = { lesson_id: string; embed: string; item_id: string; prompt: string | null; answer: string | null; expected: string | null; created_at: string };

const norm = (s: string) => s.toLowerCase().replace(/[.,!?;:„”"']/g, '').replace(/\s+/g, ' ').trim();

/** Помилка → картка з двома варіантами (його відповідь і правильна). null — із цього картки не зробити. */
export function mistakeCard(r: MistakeRow): Omit<ReviewMistake, 'date'> | null {
  const prompt = (r.prompt ?? '').trim();
  const a = (r.answer ?? '').trim();
  const e = (r.expected ?? '').trim();
  if ((prompt.match(/_{2,}/g) ?? []).length !== 1 || prompt.length > 160) return null;
  if (!a || !e || a.startsWith('👁') || a.length > 25 || e.length > 25 || /[/|(→]/.test(e) || !/\p{L}/u.test(a)) return null;
  if (norm(a) === norm(e)) return null;
  const key = `m:${r.lesson_id}|${r.embed}|${r.item_id}`;
  if (!REVIEW_KEY.test(key)) return null;
  const right = [...key].reduce((n, c) => n + c.charCodeAt(0), 0) % 2;
  return { kind: 'mistake', key, prompt: prompt.replace(/_{2,}/, '…'), options: right ? [a, e] : [e, a], right };
}
