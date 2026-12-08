#!/usr/bin/env node
/**
 * Переклад усіх власних слів («Мої колоди», таблиця student_words) на всі мови сайту:
 * uk · ru · en · pl → колонка i18n (міграція 0026). Перекладає лише слова без повного i18n.
 * Мова, якою слово вписали (tr_lang), береться дослівно; pl — коротке польське пояснення.
 *
 *   NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… OPENAI_API_KEY=… node scripts/translate_my_words.mjs [--dry]
 *
 * Сайт і сам доперекладає слова при першому показі (src/lib/word-i18n.ts) — скрипт для масового прогону.
 * 08.12.2026 усі 70 тодішніх слів перекладено разово через SQL (ключів у shell немає).
 */
import { createClient } from '@supabase/supabase-js';
import OpenAI from 'openai';

const LOCALES = ['uk', 'ru', 'en', 'pl'];
const BATCH = 30;
const dry = process.argv.includes('--dry');
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const aiKey = (process.env.OPENAI_API_KEY ?? process.env.OpenAI_key)?.trim();
if (!url || !key || !aiKey) {
  console.error('Потрібні NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY');
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });
const ai = new OpenAI({ apiKey: aiKey });

const complete = (i) => i && LOCALES.every((l) => i[l]?.t);
const pair = { type: 'object', additionalProperties: false, required: ['t', 'ex'], properties: { t: { type: 'string' }, ex: { type: 'string' } } };

async function translate(chunk) {
  const r = await ai.chat.completions.create({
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
          properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: LOCALES, properties: { uk: pair, ru: pair, en: pair, pl: pair } } } },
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
          'Keep it as short as the given translation. Never add comments.',
      },
      {
        role: 'user',
        content: JSON.stringify(chunk.map((w) => ({ term: w.term, forms: w.forms ?? '', src: w.tr_lang, translation: w.translation, example: w.example ?? '', example_tr: w.example_tr ?? '' }))),
      },
    ],
  });
  return JSON.parse(r.choices[0]?.message?.content ?? '{}').items ?? [];
}

const { data, error } = await db.from('student_words').select('id, term, forms, translation, tr_lang, example, example_tr, i18n').is('deleted_at', null).limit(10000);
if (error) throw error;
const todo = data.filter((w) => !complete(w.i18n));
console.log(`слів: ${data.length}, без перекладів: ${todo.length}`);
let done = 0;
for (let i = 0; i < todo.length; i += BATCH) {
  const chunk = todo.slice(i, i + BATCH);
  const res = await translate(chunk);
  for (const [k, w] of chunk.entries()) {
    const got = res[k];
    if (!got) continue;
    const i18n = Object.fromEntries(LOCALES.map((l) => [l, { t: String(got[l]?.t ?? '').trim(), ex: String(got[l]?.ex ?? '').trim() }]));
    i18n[w.tr_lang] = { t: w.translation, ex: w.example_tr ?? '' };
    if (dry) console.log(w.term, JSON.stringify(i18n));
    else {
      const { error: e } = await db.from('student_words').update({ i18n }).eq('id', w.id);
      if (e) console.error('ERR', w.id, e.message);
      else done++;
    }
  }
}
console.log(dry ? 'dry run — нічого не записано' : `записано: ${done}`);
