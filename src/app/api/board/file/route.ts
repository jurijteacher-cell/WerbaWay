import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { BOARD_BUCKET, DOC_EXT, IMG_EXT, MAX_FILE_BYTES, extOf } from '@/lib/board/types';

export const dynamic = 'force-dynamic';

let bucketReady = false;

/**
 * POST /api/board/file { name, size } → { path, token, url }
 * Файл на дошку: лише викладач. Сам файл іде з браузера напряму в Supabase Storage за одноразовим
 * підписаним посиланням (Vercel не пропускає тіла понад 4,5 МБ, а PDF буває більшим).
 * Бакет board-files публічний: шлях містить випадковий UUID, посилання знають лише викладач і глядачі дошки.
 */
export async function POST(req: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (me?.role !== 'teacher') return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const b = (await req.json().catch(() => null)) as { name?: unknown; size?: unknown } | null;
  const name = typeof b?.name === 'string' ? b.name : '';
  const size = typeof b?.size === 'number' ? b.size : -1;
  const ext = extOf(name);
  if (!ext || (!IMG_EXT.includes(ext) && !DOC_EXT.includes(ext))) return NextResponse.json({ error: 'type' }, { status: 415 });
  if (size < 0 || size > MAX_FILE_BYTES) return NextResponse.json({ error: 'size' }, { status: 413 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'storage' }, { status: 503 });
  if (!bucketReady) {
    const { data } = await admin.storage.getBucket(BOARD_BUCKET);
    if (!data) {
      const { error } = await admin.storage.createBucket(BOARD_BUCKET, { public: true, fileSizeLimit: MAX_FILE_BYTES });
      if (error && !/exist/i.test(error.message)) return NextResponse.json({ error: 'bucket' }, { status: 500 });
    }
    bucketReady = true;
  }

  // ім'я файлу лишаємо впізнаваним (видно в переглядачі документів), але без пробілів і не-ASCII
  const base = name.replace(/\.[^.]*$/, '').normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'file';
  const path = `${crypto.randomUUID()}/${base}.${ext}`;
  const { data, error } = await admin.storage.from(BOARD_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ error: 'upload' }, { status: 500 });
  const url = admin.storage.from(BOARD_BUCKET).getPublicUrl(path).data.publicUrl;
  return NextResponse.json({ path: data.path, token: data.token, url });
}
