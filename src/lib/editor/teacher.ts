import 'server-only';
import { createClient } from '@/lib/supabase/server';

/** Викладач за сесією або null (для маршрутів редактора) */
export async function teacher() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  return data?.role === 'teacher' ? { supabase, user } : null;
}
