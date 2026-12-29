import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** Учень побачив політ на планету рівня — удруге сам він не програється. */
export async function POST(req: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { level?: string } | null;
  const { error } = await supabase.rpc('mark_level_seen', { p_level: String(body?.level ?? '') });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
