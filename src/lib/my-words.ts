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
