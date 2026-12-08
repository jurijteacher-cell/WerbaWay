import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { fillMissingI18n } from '@/lib/word-i18n';
import type { MyWord } from '@/lib/my-words';
import { resolveOwner } from '../owner';

export const dynamic = 'force-dynamic';

/** Доперекласти на всі мови сайту слова колод власника, яким бракує перекладу (старі слова). */
export async function POST(req: Request) {
  const supabase = createClient();
  const b = (await req.json().catch(() => null)) as { studentId?: string } | null;
  const o = await resolveOwner(supabase, b?.studentId);
  if (!o.ok) return NextResponse.json({ error: o.error }, { status: o.status });
  const { data } = await supabase
    .from('student_words')
    .select('*')
    .eq('student_id', o.ownerId)
    .is('deleted_at', null)
    .is('i18n', null)
    .limit(120);
  const rows = (data ?? []) as MyWord[];
  const filled = await fillMissingI18n(supabase, rows);
  return NextResponse.json({ words: filled.filter((w) => w.i18n) });
}
