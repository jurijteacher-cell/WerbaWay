import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { MAX_MEANINGS, joinMeanings, nextDeckNo, sameMeaning, splitMeanings, wordKey, wordTr, type MyWord } from '@/lib/my-words';
import { resolveOwner } from './owner';
import { translateWords } from '@/lib/word-i18n';

export const dynamic = 'force-dynamic';

const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

/** Нове слово в колоду власника (по 20 слів у колоді). Викладач у класі → ще й картка в чат учня. */
export async function POST(req: Request) {
  const supabase = createClient();
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const o = await resolveOwner(supabase, b?.studentId as string | undefined);
  if (!o.ok) return NextResponse.json({ error: o.error }, { status: o.status });
  const term = clip(b?.term, 120);
  const translation = clip(b?.translation, 200);
  if (!term || !translation) return NextResponse.json({ error: 'empty' }, { status: 400 });
  const source = b?.source === 'ai' || b?.source === 'ai-edited' ? b.source : 'manual';

  const forms = clip(b?.forms, 200) || null;
  const example = clip(b?.example, 300) || null;
  const example_tr = clip(b?.example_tr, 300) || null;
  // таке слово вже є → другої картки не робимо; новий переклад — ще одне значення на тій самій
  const { data: mine } = await supabase.from('student_words').select('*').eq('student_id', o.ownerId).is('deleted_at', null).limit(2000);
  const had = ((mine ?? []) as MyWord[]).find((w) => wordKey(w.term) === wordKey(term));
  if (had) {
    const cur = wordTr(had, o.lang);
    const old = splitMeanings(cur.t);
    const exNew = splitMeanings(example);
    const exNewTr = splitMeanings(example_tr);
    const add = splitMeanings(translation)
      .map((t, i) => ({ t, ex: exNew[i] ?? '', tr: exNewTr[i] ?? '' }))
      .filter((m) => !old.some((x) => sameMeaning(x, m.t)))
      .slice(0, MAX_MEANINGS - old.length);
    const merged = {
      translation: joinMeanings([...old, ...add.map((m) => m.t)]),
      example: add.every((m) => m.ex) ? joinMeanings([...splitMeanings(had.example), ...add.map((m) => m.ex)], ' ') || null : had.example,
      example_tr: add.every((m) => m.ex && m.tr) ? joinMeanings([...splitMeanings(cur.ex), ...add.map((m) => m.tr)], ' ') || null : cur.ex || null,
    };
    if (!add.length || merged.translation.length > 200 || (merged.example ?? '').length > 300 || (merged.example_tr ?? '').length > 300)
      return NextResponse.json({ word: had, dup: true, chat: null });
    const [i18n] = await translateWords([{ term: had.term, forms: had.forms, ...merged, tr_lang: o.lang }]);
    const { data } = await supabase.from('student_words').update({ ...merged, tr_lang: o.lang, i18n }).eq('id', had.id).select().maybeSingle();
    return NextResponse.json({ word: data ?? had, dup: true, more: !!data, chat: null });
  }
  // переклад на всі мови сайту — паралельно з підрахунком колоди; не вийшло → null, доперекладеться при показі
  const [deck_no, [i18n]] = await Promise.all([
    nextDeckNo(supabase, o.ownerId),
    translateWords([{ term, forms, translation, example, example_tr, tr_lang: o.lang }]),
  ]);
  const { data: word, error } = await supabase
    .from('student_words')
    .insert({
      student_id: o.ownerId,
      deck_no,
      term,
      forms,
      translation,
      tr_lang: o.lang,
      example,
      example_tr,
      i18n,
      source,
      created_by: o.userId,
    })
    .select()
    .single();
  if (error || !word) return NextResponse.json({ error: error?.message ?? 'insert' }, { status: 400 });

  // викладач додав слово учню → картка в чаті (клієнт ще розішле її по каналу dock)
  let chat = null;
  if (o.role === 'teacher' && o.ownerId !== o.userId) {
    const { data } = await supabase
      .from('class_messages')
      .insert({
        student_id: o.ownerId,
        sender_id: o.userId,
        sender_role: 'teacher',
        kind: 'word',
        body: `${term} — ${translation}`,
        meta: { word_id: word.id, term, example: word.example, example_tr: word.example_tr, forms: word.forms, i18n: word.i18n ?? null },
      })
      .select()
      .single();
    chat = data ?? null;
  }
  return NextResponse.json({ word, chat });
}
