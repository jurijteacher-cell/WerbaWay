import type { SupabaseClient } from '@supabase/supabase-js';
import type { Word } from '@/lib/words';
import type { Locale } from '@/i18n/config';

/** «Мої колоди»: слова, які додав сам власник або викладач у класі. По 20 слів у колоді; заповнилась — нова. */
export const MY_DECK_SIZE = 20;
export const MY_SLUG = /^my-[1-9][0-9]{0,3}$/;

export type MyWord = {
  id: string;
  student_id: string;
  deck_no: number;
  term: string;
  forms: string | null;
  translation: string;
  tr_lang: 'uk' | 'ru' | 'en' | 'pl';
  example: string | null;
  example_tr: string | null;
  note: string | null;
  source: 'ai' | 'ai-edited' | 'manual';
  created_by: string;
  created_at: string;
  /** переклади на всі мови сайту (міграція 0026); null — ще не перекладено */
  i18n?: WordI18n | null;
};

/** { мова: { t: переклад слова, ex: переклад прикладу } } */
export type WordI18n = Record<Locale, { t: string; ex: string }>;

/** Переклад слова й прикладу мовою сайту; немає — мовою, якою слово вписали. */
export function wordTr(w: Pick<MyWord, 'translation' | 'example_tr' | 'i18n'>, locale: Locale): { t: string; ex: string } {
  const v = w.i18n?.[locale];
  if (v?.t) return { t: v.t, ex: v.ex ?? '' };
  return { t: w.translation, ex: w.example_tr ?? '' };
}

/** Одне слово, хоч як його вписали: регістр, пробіли й розділові знаки по краях не рахуються. */
export const wordKey = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** Кілька значень одного слова живуть в одній картці: «1) пояснювати; 2) перекладати» (Юра, 29.12.2026). */
export const MAX_MEANINGS = 3;
export const splitMeanings = (s: string | null | undefined): string[] => {
  const v = (s ?? '').trim();
  if (!v.startsWith('1) ')) return v ? [v] : [];
  return v.split(/(?:^|[;\s]\s*)[1-9]\) /).map((x) => x.trim()).filter(Boolean);
};
/** sep: «; » для перекладів, « » для речень-прикладів */
export const joinMeanings = (a: string[], sep = '; '): string => (a.length > 1 ? a.map((x, i) => `${i + 1}) ${x}`).join(sep) : a[0] ?? '');
/** Те саме значення, якщо в перекладів є спільне слово-синонім («почати» і «почати, розпочати»). */
export const sameMeaning = (a: string, b: string): boolean => {
  const syn = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, '').split(/[,;/]/).map((x) => x.trim()).filter(Boolean);
  const bb = new Set(syn(b));
  return syn(a).some((x) => bb.has(x));
};

export const myDeckSlug = (n: number) => `my-${n}`;

export const toWord = (w: MyWord, locale: Locale): Word => ({
  key: `${myDeckSlug(w.deck_no)}:${w.id}`,
  slug: myDeckSlug(w.deck_no),
  id: w.id,
  term: w.term,
  tr: wordTr(w, locale).t,
  def: '',
  ex: w.example ?? '',
  pos: w.forms ?? '',
  group: '',
});

/** До якої колоди піде нове слово: остання, якщо в ній < 20, інакше наступна. */
export async function nextDeckNo(supabase: SupabaseClient, ownerId: string): Promise<number> {
  const { data: last } = await supabase
    .from('student_words')
    .select('deck_no')
    .eq('student_id', ownerId)
    .is('deleted_at', null)
    .order('deck_no', { ascending: false })
    .limit(1);
  const n = (last?.[0]?.deck_no as number | undefined) ?? 1;
  const { count } = await supabase
    .from('student_words')
    .select('id', { count: 'exact', head: true })
    .eq('student_id', ownerId)
    .eq('deck_no', n)
    .is('deleted_at', null);
  return (count ?? 0) >= MY_DECK_SIZE ? n + 1 : n;
}
