import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { loadPage } from '@/lib/pages/pages';
import { postLessonChat } from '@/lib/lesson-chat';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

/**
 * POST { studentId, slug } — задати учню лекцію одним кліком (картка учня → «Наступна лекція»):
 * відкриває лекцію в його «Курсі» (student_access, kind=lesson) і пише в чат класу картку з кнопкою «Перейти до лекції».
 * Повертає рядок чату — клієнт розсилає його в живий канал учня.
 */
export async function POST(req: Request) {
  await syncContent();
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (me?.role !== 'teacher') return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const { studentId, slug } = (await req.json().catch(() => ({}))) as { studentId?: string; slug?: string };
  const page = slug ? loadPage(slug) : null;
  if (!studentId || !slug || !page) return NextResponse.json({ error: 'bad request' }, { status: 400 });

  const { error } = await supabase.from('student_access').upsert({ student_id: studentId, kind: 'lesson', ref: slug, granted_by: user.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const chat = await postLessonChat(supabase, { studentId, teacherId: user.id, meta: page.meta });
  return NextResponse.json({ ok: true, chat });
}
