import 'server-only';
import { readFileSync } from 'fs';
import path from 'path';
import type { Locale } from '@/i18n/config';
import { canSee, type Access } from '@/lib/pages/access';
import { listPages, pageSpeaks, type PageMeta } from '@/lib/pages/pages';

/**
 * Граматичний довідник (/grammar). Дані — src/content/grammar/handbook.json,
 * їх збирає scripts/build_grammar_handbook.py з лекцій і вправ (теги grammar_point).
 */

export type Names = { uk: string; ru: string; pl: string; en: string };
export type TheoryRef = { page: string; h2: number; h3: number | null };
export type BoardRef = { page: string; src: string; title: string };
export type ExerciseRef = { page: string; lesson: string; kind: 'grammar' | 'exam'; blocks: string[]; titles: string[] };
export type Topic = {
  tag: string;
  level: string;
  group: string;
  pl: string;
  uk: string;
  ru: string;
  en: string;
  theory: TheoryRef[];
  boards: BoardRef[];
  exercises: ExerciseRef[];
};
type PageInfo = { title: string; level: string | null; gloss: string };
type Handbook = { levels: string[]; groups: { id: string; names: Names }[]; pages: Record<string, PageInfo>; topics: Topic[] };

let cache: Handbook | null = null;
function handbook(): Handbook {
  if (cache && process.env.NODE_ENV === 'production') return cache;
  cache = JSON.parse(readFileSync(path.join(process.cwd(), 'src/content/grammar/handbook.json'), 'utf8')) as Handbook;
  return cache;
}

export const GRAMMAR_LEVELS = (): string[] => handbook().levels;
export const grammarGroups = () => handbook().groups;

/** Підпис теми мовою інтерфейсу; для польської — сама польська назва (вона ж головна) */
export function topicNote(t: Topic, locale: Locale): string | null {
  if (locale === 'pl') return null;
  return t[locale];
}

export function pageTitle(slug: string, metas: Map<string, PageMeta>): string {
  return metas.get(slug)?.title ?? handbook().pages[slug]?.title ?? slug;
}

/**
 * Що з теми бачить цей користувач: лише лекції, доступні йому (canSee).
 * Із кількох лекцій перевага тим, що пояснюють його мовою; якщо таких немає — показуємо будь-які.
 */
export function visibleTopic(t: Topic, access: Access, metas: Map<string, PageMeta>, locale: Locale): Topic | null {
  const pages = handbook().pages;
  const ok = (slug: string) => {
    const m = metas.get(slug);
    return !!m && canSee(m, access);
  };
  const speaks = (slug: string) => pageSpeaks(slug, pages[slug]?.gloss ?? 'uk', locale);
  const pick = <T extends { page: string }>(xs: T[]) => {
    const seen = xs.filter((x) => ok(x.page));
    const mine = seen.filter((x) => speaks(x.page));
    return mine.length ? mine : seen;
  };
  const theory = pick(t.theory);
  const boards = pick(t.boards);
  const exercises = pick(t.exercises);
  if (!theory.length && !boards.length && !exercises.length) return null;
  return { ...t, theory, boards, exercises };
}

/** Мапа slug → шапка лекції (заголовки, курси) для перевірки доступу */
export function pageMetas(locale: Locale): Map<string, PageMeta> {
  return new Map(listPages(locale).map((p) => [p.slug, p]));
}

export function allTopics(): Topic[] {
  return handbook().topics;
}

export function findTopic(tag: string): Topic | null {
  return handbook().topics.find((t) => t.tag === tag) ?? null;
}

export function exerciseSrc(e: ExerciseRef): string {
  return `/embed/${e.lesson}/${e.kind}?blocks=${e.blocks.join(',')}`;
}
