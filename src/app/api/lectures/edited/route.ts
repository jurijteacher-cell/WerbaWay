import { NextResponse } from 'next/server';
import { createAnonClient } from '@/lib/supabase/anon';
import { EDITABLE_RE, type Files } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

/**
 * GET — опубліковані в редакторі лекції, яких ще немає у файлах репо. Читає scripts/sync-lectures.mjs
 * (GitHub Action sync-lectures і Claude на початку роботи з лекцією). Це той самий текст, що видно на сайті.
 */
export async function GET() {
  const { data, error } = await createAnonClient().from('lecture_published').select('slug, files, base, published_at').is('merged_at', null).order('published_at');
  if (error) return NextResponse.json({ error: error.message }, { status: 503 });
  const lessons = (data ?? []).map((r) => ({
    slug: r.slug as string,
    published_at: r.published_at as string,
    base: r.base as Record<string, string | null>,
    files: Object.fromEntries(Object.entries(r.files as Files).filter(([k]) => EDITABLE_RE.test(k))),
  }));
  return NextResponse.json({ lessons }, { headers: { 'cache-control': 'no-store' } });
}
