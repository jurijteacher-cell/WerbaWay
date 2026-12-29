import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import type { MyWord } from '@/lib/my-words';

/**
 * Нове слово в колоді учня → картка в чаті, хто б його не додав: викладач на уроці бачить, що взяв учень (Юра, 29.12.2026).
 * Картка учня одразу «прочитана»: ні лічильника, ні дзвіночка, ні звуку. Права учня в чаті — лише текст, тож її пише сервер.
 */
export async function postWordChat(supabase: SupabaseClient, o: { role: 'teacher' | 'student'; userId: string; ownerId: string }, w: MyWord, slug = '') {
  const own = o.ownerId === o.userId;
  if (o.role === 'teacher' && own) return null; // власна колода викладача
  const db = o.role === 'student' ? createAdminClient() : supabase;
  if (!db) return null;
  const { data, error } = await db
    .from('class_messages')
    .insert({
      student_id: o.ownerId,
      sender_id: o.userId,
      sender_role: o.role,
      kind: 'word',
      body: `${w.term} — ${w.translation}`,
      meta: { word_id: w.id, term: w.term, example: w.example, example_tr: w.example_tr, forms: w.forms, i18n: w.i18n ?? null },
      ...(o.role === 'student' ? { read_at: new Date().toISOString(), lesson_slug: slug || null } : {}),
    })
    .select()
    .single();
  if (error) console.error('[word-chat]', error.message);
  return data ?? null;
}

/** Учень прибрав своє слово → його картка в чаті теж зникає. */
export async function dropWordChat(userId: string, wordId: string) {
  await createAdminClient()
    ?.from('class_messages')
    .update({ deleted_at: new Date().toISOString() })
    .eq('student_id', userId)
    .eq('sender_role', 'student')
    .eq('kind', 'word')
    .eq('meta->>word_id', wordId);
}
