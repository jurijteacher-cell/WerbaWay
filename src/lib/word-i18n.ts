import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getOpenAIClient } from '@/lib/openai';
import { LOCALES, type Locale } from '@/i18n/config';
import { myDeckSlug, toWord, type MyWord, type WordI18n } from '@/lib/my-words';
import type { Deck, Word } from '@/lib/words';

/**
 * Переклади власних слів на всі мови сайту (uk · ru · en · pl) — щоб, коли учень перемикає
 * мову сайту, його слова теж були тією мовою. Джерело — translation / example_tr мовою tr_lang;
 * для неї беремо текст як є, решту перекладає модель. pl — коротке польське пояснення
 * (сам термін і так польський), як у /api/words/suggest.
 */

type Src = { term: string; forms?: string | null; translation: string; example?: string | null; example_tr?: string | null; tr_lang: Locale };

const BATCH = 30;
const pair = { type: 'object', additionalProperties: false, required: ['t', 'ex'], properties: { t: { type: 'string' }, ex: { type: 'string' } } } as const;

export async function translateWords(items: Src[]): Promise<(WordI18n | null)[]> {
  const out: (WordI18n | null)[] = items.map(() => null);
  const ai = getOpenAIClient();
  if (!ai || !items.length) return out;
  for (let i = 0; i < items.length; i += BATCH) {
    const chunk = items.slice(i, i + BATCH);
    try {
      const r = await ai.chat.completions.create(
        {
          model: 'gpt-4o-mini',
          temperature: 0.2,
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'word_i18n',
              strict: true,
              schema: {
                type: 'object',
                additionalProperties: false,
                required: ['items'],
                properties: {
                  items: {
                    type: 'array',
                    items: { type: 'object', additionalProperties: false, required: [...LOCALES], properties: { uk: pair, ru: pair, en: pair, pl: pair } },
                  },
                },
              },
            },
          },
          messages: [
            {
              role: 'system',
              content:
                'You translate vocabulary cards for learners of Polish. Each input card has a Polish term (with optional forms and a Polish example), ' +
                'a translation in language `src` and optionally a translation of the example in `src`. For every card, in the same order, return: ' +
                'uk, ru, en — t: short translation of the Polish term into Ukrainian / Russian / English, matching the meaning of the given translation; ' +
                'ex: translation of the Polish example into that language ("" if there is no example). ' +
                'pl — t: a short, simple Polish explanation or synonym of the term (A2–B1 level), never the term itself; ex: "". ' +
                'If the translation or the example is numbered ("1) …; 2) …"), the word has several meanings: number every t and every ex the same way, in the same order. ' +
                'Keep it as short as the given translation. Never add comments.',
            },
            {
              role: 'user',
              content: JSON.stringify(
                chunk.map((w) => ({ term: w.term, forms: w.forms ?? '', src: w.tr_lang, translation: w.translation, example: w.example ?? '', example_tr: w.example_tr ?? '' }))
              ),
            },
          ],
        },
        { timeout: 20000 }
      );
      const j = JSON.parse(r.choices[0]?.message?.content ?? 'null') as { items?: WordI18n[] } | null;
      chunk.forEach((w, k) => {
        const got = j?.items?.[k];
        if (!got) return;
        const res = {} as WordI18n;
        for (const l of LOCALES) res[l] = { t: String(got[l]?.t ?? '').trim().slice(0, 200), ex: String(got[l]?.ex ?? '').trim().slice(0, 300) };
        // мова, якою слово вписали, — дослівно як вписали
        res[w.tr_lang] = { t: w.translation, ex: w.example_tr ?? '' };
        out[i + k] = res;
      });
    } catch (e) {
      console.error('[word-i18n]', e instanceof Error ? e.message : String(e));
    }
  }
  return out;
}

/** Чи бракує перекладу хоча б однією мовою сайту. */
export const needsI18n = (w: Pick<MyWord, 'i18n'>) => !w.i18n || LOCALES.some((l) => !w.i18n?.[l]?.t);

/**
 * Доперекласти слова, яким бракує мов (старі слова, або OpenAI тоді не відповів), і записати в базу.
 * Повертає ті самі рядки з заповненим i18n. Помилка — рядки як були: показ піде мовою tr_lang.
 */
export async function fillMissingI18n<T extends MyWord>(supabase: SupabaseClient, rows: T[], max = 120): Promise<T[]> {
  const todo = rows.filter(needsI18n).slice(0, max);
  if (!todo.length) return rows;
  const res = await translateWords(todo);
  const byId = new Map<string, WordI18n>();
  await Promise.all(
    todo.map(async (w, k) => {
      const v = res[k];
      if (!v) return;
      byId.set(w.id, v);
      await supabase.from('student_words').update({ i18n: v }).eq('id', w.id);
    })
  );
  return rows.map((w) => (byId.has(w.id) ? { ...w, i18n: byId.get(w.id)! } : w));
}

/** Колоди власника (student_id): `my-1`, `my-2`… у порядку номерів, переклад — мовою сайту. */
export async function loadMyDecks(supabase: SupabaseClient, ownerId: string, title: (n: number) => string, locale: Locale): Promise<Deck[]> {
  const { data } = await supabase
    .from('student_words')
    .select('*')
    .eq('student_id', ownerId)
    .is('deleted_at', null)
    .order('deck_no', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(2000);
  const rows = await fillMissingI18n(supabase, (data ?? []) as MyWord[]);
  const by = new Map<number, Word[]>();
  for (const w of rows) by.set(w.deck_no, [...(by.get(w.deck_no) ?? []), toWord(w, locale)]);
  return [...by.entries()].map(([n, words]) => ({ slug: myDeckSlug(n), title: title(n), groups: [], words }));
}
