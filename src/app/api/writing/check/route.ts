import { NextRequest, NextResponse } from 'next/server';
import { createUserClient } from '@/lib/supabase/user-token';
import { checkWriting } from '@/lib/writing-check';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** перевірок на учня за добу: досить на всі домашки, але не дає «спалити» ключ */
const DAILY_LIMIT = 40;
const mem = new Map<string, number[]>();

/**
 * POST /api/writing/check { token, lessonId, itemKey, prompt, text, locale } → { grade }
 * AI-оцінка письмового завдання за критеріями іспиту. Лише для увійденого учня (токен Supabase).
 */
export async function POST(req: NextRequest) {
  await syncContent();
  let b: { token?: string; lessonId?: string; itemKey?: string; prompt?: string; text?: string; locale?: string };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const text = String(b.text ?? '').trim();
  const lessonId = String(b.lessonId ?? '').trim();
  if (!b.token || !lessonId || !/^[a-z0-9][a-z0-9-]*$/.test(lessonId) || !text) return NextResponse.json({ error: 'bad request' }, { status: 400 });
  if (text.length > 6000) return NextResponse.json({ error: 'too_long' }, { status: 413 });
  if (text.split(/\s+/).length < 5) return NextResponse.json({ error: 'too_short' }, { status: 400 });

  const supabase = createUserClient(b.token);
  const { data: u, error } = await supabase.auth.getUser(b.token);
  if (error || !u.user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const uid = u.user.id;

  // ліміт: з бази (усі інстанси), а якщо таблиці ще немає — у пам'яті цього інстансу
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count, error: cErr } = await supabase.from('writing_checks').select('id', { count: 'exact', head: true }).eq('user_id', uid).gte('created_at', since);
  const recent = (mem.get(uid) ?? []).filter((x) => x > Date.now() - 24 * 3600 * 1000);
  if ((cErr ? recent.length : count ?? 0) >= DAILY_LIMIT) return NextResponse.json({ error: 'limit' }, { status: 429 });

  const locale = ['uk', 'ru', 'pl', 'en'].includes(String(b.locale)) ? String(b.locale) : 'uk';
  const prompt = String(b.prompt ?? '').slice(0, 3000);
  const grade = await checkWriting({ lessonId, prompt, text, locale });
  if (!grade) return NextResponse.json({ error: 'ai_unavailable' }, { status: 503 });

  mem.set(uid, [...recent, Date.now()]);
  const { error: iErr } = await supabase.from('writing_checks').insert({
    user_id: uid,
    lesson_id: lessonId,
    item_key: String(b.itemKey ?? 'writing').slice(0, 200),
    prompt: prompt || null,
    answer: text,
    grade,
  });
  if (iErr) console.error('[writing-check] insert failed', iErr.message);
  return NextResponse.json({ grade });
}
