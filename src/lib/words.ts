import { contentExists, readContent } from '@/lib/pages/store';
import path from 'path';
import { localizeExercise } from '@/lib/content-locale';
import type { Locale } from '@/i18n/config';
import glosses from '@/content/i18n/words.json';

/** Колода слів = слова однієї лекції (src/content/queue-published/<slug>-vocab.json). */

export type Word = {
  /** унікальний ключ слова: `${slug}:${id}` */
  key: string;
  slug: string;
  id: string;
  term: string;
  /** переклад мовою сайту (без locale — укр.) */
  tr: string;
  def: string;
  ex: string;
  pos: string;
  group: string;
};

export type Deck = { slug: string; title: string; groups: string[]; words: Word[] };

const DIR = path.join(process.cwd(), 'src/content/queue-published');
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Уроки для англомовних мають у `translation_uk` англійський переклад (так учень бачить його в самій лекції).
 * У папці «Слова» українець і росіянин отримують переклад своєю мовою: src/content/i18n/words.json, ключ — слово.
 * Словник без кирилиці в перекладі й без рядка у words.json ловить scripts/check_word_glosses.py.
 */
const CYR = /[а-яіїєґ]/i;
function gloss(term: string, tr: string, locale: Locale): string {
  if ((locale !== 'uk' && locale !== 'ru') || CYR.test(tr)) return tr;
  const g = (glosses as Record<string, { uk?: string; ru?: string }>)[term.trim()];
  return g?.[locale] ?? g?.uk ?? tr;
}

/** Колода уроку, написаного для англомовних (перекладів кирилицею немає зовсім). */
export const isEnglishDeck = (slug: string) => /^(pl|ru)-(a\d-|start-)?en-|^ru-a0-|-trial-/.test(slug);

/** locale — мова сайту: переклади слів беруться з карти перекладів вправи (як у самій лекції). */
export function loadDeck(slug: string, title?: string, locale?: Locale, keepSource = false): Deck | null {
  if (!SLUG_RE.test(slug)) return null;
  const f = path.join(DIR, `${slug}-vocab.json`);
  if (!contentExists(f)) return null;
  try {
    const raw = JSON.parse(readContent(f));
    const d = (locale ? localizeExercise(`${slug}-vocab.json`, raw, locale) : raw) as {
      title?: string;
      groups?: string[];
      items?: Record<string, string>[];
    };
    const words: Word[] = (d.items ?? []).map((it) => ({
      key: `${slug}:${it.id}`,
      slug,
      id: String(it.id),
      term: it.term ?? '',
      tr: locale && !keepSource ? gloss(it.term ?? '', it.translation_uk ?? '', locale) : it.translation_uk ?? '',
      def: it.definition ?? '',
      ex: it.example ?? '',
      pos: it.part_of_speech ?? '',
      group: it.group ?? '',
    }));
    return { slug, title: title ?? d.title ?? slug, groups: d.groups ?? [], words };
  } catch {
    return null;
  }
}

export type WordStat = { known: boolean; seen: number; correct: number };
