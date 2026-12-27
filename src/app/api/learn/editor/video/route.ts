import { NextResponse } from 'next/server';
import { youtubeId } from '@/lib/editor/media';
import { teacher } from '@/lib/editor/teacher';

export const dynamic = 'force-dynamic';

/** GET ?url= → { id, title }: назва ролика з YouTube (oEmbed). 404 — ролика немає або його не можна вбудувати. */
export async function GET(req: Request) {
  if (!(await teacher())) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const id = youtubeId(new URL(req.url).searchParams.get('url') ?? '');
  if (!id) return NextResponse.json({ error: 'url' }, { status: 400 });
  const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, {
    signal: AbortSignal.timeout(6000),
    cache: 'no-store',
  }).catch(() => null);
  // YouTube не відповів — ролик усе одно можна вставити, лише без назви
  if (!r || r.status >= 500 || r.status === 429) return NextResponse.json({ id, title: '' });
  if (!r.ok) return NextResponse.json({ error: 'unavailable', id }, { status: 404 });
  const d = (await r.json()) as { title?: string };
  return NextResponse.json({ id, title: d.title ?? '' });
}
