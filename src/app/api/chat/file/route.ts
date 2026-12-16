import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { CHAT_BUCKET, CHAT_FILE_MAX, chatFileKind, extOf } from '@/lib/dock/chat-file-types';

export const dynamic = 'force-dynamic';

let bucketReady = false;

/**
 * POST /api/chat/file { name, size, studentId } → { path, token, url }
 * Файл у чат: учень — лише у свою розмову, викладач — у будь-яку. Сам файл іде з браузера напряму
 * в Supabase Storage за одноразовим підписаним посиланням. Бакет chat-files публічний, шлях = <studentId>/<uuid>/<ім'я>.
 */
export async function POST(req: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const b = (await req.json().catch(() => null)) as { name?: unknown; size?: unknown; studentId?: unknown } | null;
  const name = typeof b?.name === 'string' ? b.name.slice(0, 200) : '';
  const size = typeof b?.size === 'number' ? b.size : -1;
  const studentId = typeof b?.studentId === 'string' && /^[0-9a-f-]{36}$/i.test(b.studentId) ? b.studentId : null;
  if (!studentId) return NextResponse.json({ error: 'student' }, { status: 400 });
  if (studentId !== user.id) {
    const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (me?.role !== 'teacher') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  const ext = extOf(name);
  if (!ext || !chatFileKind(name)) return NextResponse.json({ error: 'type' }, { status: 415 });
  if (size < 0 || size > CHAT_FILE_MAX) return NextResponse.json({ error: 'size' }, { status: 413 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'storage' }, { status: 503 });
  if (!bucketReady) {
    const { data } = await admin.storage.getBucket(CHAT_BUCKET);
    if (!data) {
      const { error } = await admin.storage.createBucket(CHAT_BUCKET, { public: true, fileSizeLimit: CHAT_FILE_MAX });
      if (error && !/exist/i.test(error.message)) return NextResponse.json({ error: 'bucket' }, { status: 500 });
    }
    bucketReady = true;
  }

  const base = name.replace(/\.[^.]*$/, '').normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'file';
  const path = `${studentId}/${crypto.randomUUID()}/${base}.${ext}`;
  const { data, error } = await admin.storage.from(CHAT_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ error: 'upload' }, { status: 500 });
  const url = admin.storage.from(CHAT_BUCKET).getPublicUrl(path).data.publicUrl;
  return NextResponse.json({ path: data.path, token: data.token, url });
}
