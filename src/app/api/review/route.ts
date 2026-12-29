import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isMissingTable } from '@/lib/pages/trash';
import { nextReview, REVIEW_KEY } from '@/lib/review';

/** Відповідь на картку повторення: коли показати знову; слово ще й позначається «запам'ятав» у тренажері слів. */
export async function POST(req: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { key?: string; ok?: boolean } | null;
  const key = String(body?.key ?? '');
  if (!REVIEW_KEY.test(key) || typeof body?.ok !== 'boolean') return NextResponse.json({ error: 'bad request' }, { status: 400 });
  const ok = body.ok;

  const now = new Date();

  // спершу слово: лічильник «ще не запам'ятав» має зменшитись, навіть якщо розклад повторень не записався
  if (key.startsWith('w:')) {
    const [, slug, ...rest] = key.split(':');
    const id = rest.join(':');
    const { data: w } = await supabase.from('vocab_progress').select('seen, correct').eq('student_id', user.id).eq('lesson_slug', slug).eq('word_id', id).maybeSingle();
    const { error: e2 } = await supabase.from('vocab_progress').upsert({
      student_id: user.id,
      lesson_slug: slug,
      word_id: id,
      known: ok,
      seen: (Number(w?.seen) || 0) + 1,
      correct: (Number(w?.correct) || 0) + (ok ? 1 : 0),
      updated_at: now.toISOString(),
    });
    if (e2) return NextResponse.json({ error: e2.message }, { status: 400 });
  }

  const { data: cur } = await supabase.from('review_items').select('box').eq('student_id', user.id).eq('key', key).maybeSingle();
  const { error } = await supabase
    .from('review_items')
    .upsert({ student_id: user.id, key, ...nextReview((cur?.box as number | undefined) ?? null, ok, now), reviewed_at: now.toISOString() });
  // таблиці ще немає (міграцію 0033 не застосовано) — слово вже позначено, решту пропускаємо
  if (error && !isMissingTable(error)) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}
