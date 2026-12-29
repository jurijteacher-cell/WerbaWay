import type { SupabaseClient } from '@supabase/supabase-js';

/** Скільки домашок чекає — для позначки в меню (без решти розрахунків). */
export async function countHomework(supabase: SupabaseClient, userId: string): Promise<number> {
  const { count } = await supabase
    .from('lesson_progress')
    .select('lesson_slug', { count: 'exact', head: true })
    .eq('student_id', userId)
    .not('homework_assigned_at', 'is', null)
    .is('homework_done_at', null);
  return count ?? 0;
}
