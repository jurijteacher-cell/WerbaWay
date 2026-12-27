import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { MEDIA_BUCKET, MEDIA_MAX, mediaExt } from '@/lib/editor/media';
import { SLUG_RE } from '@/lib/editor/server';
import { teacher } from '@/lib/editor/teacher';

export const dynamic = 'force-dynamic';

/**
 * POST { slug, name, size } → { path, token, url }: одноразове посилання, за яким браузер кладе фото чи
 * відео просто в Supabase Storage (Vercel не пропускає тіла понад 4,5 МБ). Лише викладач.
 */
export async function POST(req: Request) {
  if (!(await teacher())) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { slug?: string; name?: string; size?: number } | null;
  const ext = mediaExt(b?.name ?? '');
  if (!ext) return NextResponse.json({ error: 'type' }, { status: 415 });
  if (!SLUG_RE.test(b?.slug ?? '')) return NextResponse.json({ error: 'bad request' }, { status: 400 });
  if (typeof b?.size !== 'number' || b.size <= 0 || b.size > MEDIA_MAX) return NextResponse.json({ error: 'size' }, { status: 413 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'storage' }, { status: 503 });
  const path = `${b.slug}/${crypto.randomUUID()}.${ext}`;
  const { data, error } = await admin.storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ error: 'upload' }, { status: 500 });
  return NextResponse.json({ path: data.path, token: data.token, url: admin.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl });
}
