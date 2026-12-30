import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PageMeta } from '@/lib/pages/pages';
import type { ChatRow } from '@/lib/dock/protocol';

/**
 * Викладач задав лекцію → картка в чаті учня з кнопкою «Перейти до лекції» (Юра, 30.12.2026).
 * Рядок — звичайний 'text' із meta.lesson: стара вкладка без картки покаже текст і посилання-чип.
 */
export async function postLessonChat(
  supabase: SupabaseClient,
  o: { studentId: string; teacherId: string; meta: Pick<PageMeta, 'slug' | 'title' | 'icon'> }
): Promise<ChatRow | null> {
  const { slug, title, icon } = o.meta;
  const { data, error } = await supabase
    .from('class_messages')
    .insert({
      student_id: o.studentId,
      sender_id: o.teacherId,
      sender_role: 'teacher',
      kind: 'text',
      body: `📚 Нова лекція: ${icon ? `${icon} ` : ''}${title}`,
      meta: { lesson: { slug, title, icon: icon ?? null } },
      lesson_slug: slug,
      page_idx: 0,
    })
    .select()
    .single();
  if (error) console.error('[lesson-chat]', error.message);
  return (data as ChatRow | null) ?? null;
}

/** Лекцію закрили → її картки зникають із чату: кнопка вела б у закриту лекцію. Повертає id прибраних. */
export async function dropLessonChat(supabase: SupabaseClient, studentId: string, slug: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('class_messages')
    .update({ deleted_at: new Date().toISOString() })
    .eq('student_id', studentId)
    .eq('sender_role', 'teacher')
    .eq('meta->lesson->>slug', slug)
    .is('deleted_at', null)
    .select('id');
  if (error) console.error('[lesson-chat]', error.message);
  return (data ?? []).map((r) => r.id as string);
}
