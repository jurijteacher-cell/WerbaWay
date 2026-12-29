import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { LEVELS } from '@/lib/grammar-registry';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Викладач ставить рівень учня вручну; порожній — рівень знову рахує сайт. */
export async function POST(req: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (profile?.role !== 'teacher') return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const body = (await req.json().catch(() => null)) as { studentId?: string; level?: string | null } | null;
  const level = body?.level || null;
  if (!UUID.test(String(body?.studentId ?? '')) || (level && !(LEVELS as readonly string[]).includes(level)))
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  const { error } = await supabase.from('student_levels').upsert({ student_id: body!.studentId, level, updated_at: new Date().toISOString() });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
