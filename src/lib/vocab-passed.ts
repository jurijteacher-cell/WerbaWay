import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAttempts, type AttemptRow } from '@/lib/analytics';
import { windowBlockIds } from '@/lib/pages/exercise-blocks';
import { buildPages, loadPage, type BookPage } from '@/lib/pages/pages';
import { canCache, onContentChange } from '@/lib/pages/store';
import { loadDeck } from '@/lib/words';

/**
 * Лекції, у яких учень пройшов słownictwo, навіть якщо сама лекція ще не пройдена на 40 % (Юра, 27.12.2026):
 * на занятті часто встигають лише слова, і колода має з'явитись у «Словах» одразу.
 *
 * Слова пройдені, якщо є хоч одне:
 *   1) сторінку-вправу розділу зі словами (картки або вправа на слова) позначено «Пройдено» чи вона була на екрані ≥ 15 с;
 *   2) у картках лекції оцінено хоч одне слово («znam» / «powtórzę»);
 *   3) у вправах цього розділу дано відповіді щонайменше на MIN_ANSWERS завдань.
 * Нічого не зберігаємо — рахуємо зі слідів учня, тож правило діє й на все, що пройдено раніше.
 * Домашка й історія лекцій від цього не залежать: там лишається 40 % (lesson_progress).
 */

const MIN_ANSWERS = 4;
const PAGE = 1000;

type PageRow = { lesson_slug: string; page_key: string; done_at: string };
type MarkRow = { lesson_id: string; data: unknown; updated_at: string };
type VocabSection = {
  /** ключі сторінок-вправ розділу зі словами */
  keys: Set<string>;
  /** ключі текстових сторінок лекції: вони самі слів не зараховують */
  texts: Set<string>;
  /** розділ без номера — номер змінюється, коли лекцію доповнюють, а старі сліди лишаються */
  names: Set<string>;
  /** блоки grammar.json, що стоять у цьому розділі */
  blocks: Set<string>;
};

const isExercise = (p: BookPage) => p.kind !== 'text' && p.kind !== 'goal' && p.kind !== 'video';
const sectionId = (key: string) => key.split('~')[0];
const sectionName = (key: string) => sectionId(key).replace(/^\d+-?/, '');

const cache = new Map<string, VocabSection | null>();
onContentChange(() => cache.clear());

function vocabSection(slug: string): VocabSection | null {
  const hit = canCache() ? cache.get(slug) : undefined;
  if (hit !== undefined) return hit;
  let out: VocabSection | null = null;
  const page = loadDeck(slug)?.words.length ? loadPage(slug) : null;
  if (page) {
    const book = buildPages(page);
    const ids = new Set(book.filter((p) => p.kind === 'vocab').map((p) => sectionId(p.key)));
    const own = book.filter((p) => ids.has(sectionId(p.key)) && isExercise(p));
    if (own.length) {
      out = {
        keys: new Set(own.map((p) => p.key)),
        texts: new Set(book.filter((p) => !isExercise(p)).map((p) => p.key)),
        // «intro» і порожня назва (розділ нелатинкою) нічого не кажуть про зміст — для них лише точний ключ
        names: new Set([...ids].map(sectionName).filter((n) => n && n !== 'intro')),
        blocks: new Set(own.filter((p) => p.kind === 'grammar').flatMap((p) => windowBlockIds(p.url) ?? [])),
      };
    }
  }
  cache.set(slug, out);
  return out;
}

function isVocabPage(sec: VocabSection, key: string): boolean {
  if (sec.keys.has(key)) return true;
  return !sec.texts.has(key) && !key.endsWith('~text') && sec.names.has(sectionName(key));
}

/** slug лекції → коли учень уперше працював з її словами */
export function passedVocab(src: { pageRows: PageRow[]; marks: MarkRow[]; attempts: AttemptRow[] }): Map<string, string> {
  const out = new Map<string, string>();
  const add = (slug: string, at: string) => {
    const cur = out.get(slug);
    if (!cur || at < cur) out.set(slug, at);
  };
  for (const r of src.pageRows) {
    const sec = vocabSection(r.lesson_slug);
    if (sec && isVocabPage(sec, r.page_key)) add(r.lesson_slug, r.done_at);
  }
  for (const r of src.marks) {
    const marks = (r.data as { marks?: Record<string, unknown> } | null)?.marks;
    if (marks && Object.keys(marks).length && vocabSection(r.lesson_id)) add(r.lesson_id, r.updated_at);
  }
  const answered = new Map<string, { items: Set<string>; at: string }>();
  for (const a of src.attempts) {
    if (a.embed !== 'grammar' || !vocabSection(a.lesson_id)?.blocks.has(a.item_id.split(':')[0])) continue;
    const cur = answered.get(a.lesson_id) ?? { items: new Set<string>(), at: a.created_at };
    cur.items.add(a.item_id);
    if (a.created_at < cur.at) cur.at = a.created_at;
    answered.set(a.lesson_id, cur);
  }
  for (const [slug, x] of answered) if (x.items.size >= MIN_ANSWERS) add(slug, x.at);
  return out;
}

/** attempts — якщо відповіді учня вже завантажено; без них RLS віддає учневі лише його власні */
export async function loadPassedVocab(supabase: SupabaseClient, userId: string, attempts?: AttemptRow[]): Promise<Map<string, string>> {
  const pages = async () => {
    const rows: PageRow[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data } = await supabase
        .from('page_progress')
        .select('lesson_slug, page_key, done_at')
        .eq('student_id', userId)
        .order('done_at')
        .order('lesson_slug')
        .order('page_key')
        .range(from, from + PAGE - 1);
      rows.push(...((data ?? []) as PageRow[]));
      if (!data || data.length < PAGE) return rows;
    }
  };
  const [pageRows, { data: marks }, answers] = await Promise.all([
    pages(),
    supabase.from('embed_state').select('lesson_id, data, updated_at').eq('student_id', userId).eq('scope', 'vocab'),
    attempts ?? fetchAttempts(supabase, { point: 'slownictwo' }),
  ]);
  return passedVocab({ pageRows, marks: (marks ?? []) as MarkRow[], attempts: answers });
}
