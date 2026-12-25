import { NextResponse, type NextRequest } from 'next/server';
import { exists, generateFiles, lessonBatches, publicUrl, storage } from '@/lib/audio/generate';
import { MAX_CHARS_PER_FILE, findFile, loadScripts, resolveFile } from '@/lib/audio/scripts';

/**
 * /audio/<file>.mp3, якого немає в public/audio/, переписується сюди (next.config → rewrites.fallback).
 * Файл описаний у src/content/audio/*.json → _warm озвучує його в Gemini TTS один раз, кладе в Supabase
 * Storage (бакет `audio`, публічний) і звідти віддаємо редиректом.
 *
 * /api/audio/_status?lesson=<id> — що описано, що вже згенеровано.
 * /api/audio/_warm?lesson=<id>[,<id2>…] — озвучити решту; кілька уроків разом беруть менше запитів (голоси спільні).
 * /api/audio/_batches?lesson=<id> — записи пакетів для точної нарізки (scripts/cut_audio.py).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: NextRequest, { params }: { params: { path: string[] } }) {
  const name = params.path.join('/');

  if (name === '_status') {
    const lesson = req.nextUrl.searchParams.get('lesson');
    const files = [];
    for (const s of loadScripts()) {
      if (lesson && s.lesson_id !== lesson) continue;
      for (const n of Object.keys(s.files)) {
        try {
          const f = resolveFile(s, n);
          files.push({ lesson: s.lesson_id, file: n, chars: f.chars, lines: f.clips.length, model: f.model, ready: await exists(f.key), url: `/audio/${n}` });
        } catch (e) {
          files.push({ lesson: s.lesson_id, file: n, error: String((e as Error).message) });
        }
      }
    }
    return NextResponse.json(
      {
        supabase_storage: Boolean(storage()),
        files,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // /api/audio/_warm?lesson=<id> — озвучити всі ще не готові файли уроку пакетами (docs/AUDIO_SITE.md).
  if (name === '_warm') {
    const lesson = req.nextUrl.searchParams.get('lesson');
    if (!lesson) return NextResponse.json({ error: 'lesson required' }, { status: 400 });
    const lessons = lesson.split(',');
    const todo: ReturnType<typeof resolveFile>[] = [];
    let ready = 0;
    for (const s of loadScripts()) {
      if (!lessons.includes(s.lesson_id)) continue;
      for (const n of Object.keys(s.files)) {
        const f = resolveFile(s, n);
        if (await exists(f.key)) ready++;
        else if (f.chars <= MAX_CHARS_PER_FILE) todo.push(f);
      }
    }
    if (!storage()) return NextResponse.json({ error: 'storage is not configured' }, { status: 503 });
    const { made, failed, limited } = await generateFiles(todo, Date.now() + 200_000);
    return NextResponse.json(
      { lesson, ready_before: ready, generated: made.length, daily_limit: limited, failed, remaining: todo.length - made.length },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // /api/audio/_batches?lesson=<id> — записи пакетів і їхні репліки для scripts/cut_audio.py
  if (name === '_batches') {
    const lesson = req.nextUrl.searchParams.get('lesson');
    if (!lesson || !/^[a-z0-9-]+$/.test(lesson)) return NextResponse.json({ error: 'lesson required' }, { status: 400 });
    if (!storage()) return NextResponse.json({ error: 'storage is not configured' }, { status: 503 });
    const batches = (await lessonBatches(lesson)).map((b) => ({ ...b, url: publicUrl(`batches/${b.batch}.wav`) }));
    return NextResponse.json({ lesson, batches }, { headers: { 'Cache-Control': 'no-store' } });
  }

  if (!/^[a-z0-9][a-z0-9/_-]*\.mp3$/.test(name)) return new NextResponse('Not found', { status: 404 });
  let f;
  try {
    f = findFile(name);
  } catch (e) {
    return new NextResponse(String((e as Error).message), { status: 500 });
  }
  if (!f) return new NextResponse('Not found', { status: 404 });
  if (f.chars > MAX_CHARS_PER_FILE) return new NextResponse('Script too long', { status: 413 });

  // озвучує лише _warm, пакетами: клік учня не має витрачати запит із денного ліміту на одне слово
  if (!(await exists(f.key))) {
    return new NextResponse('Audio is not ready', { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' } });
  }
  return NextResponse.redirect(publicUrl(f.key)!, {
    status: 302,
    // кеш CDN Vercel чиститься при кожному деплої, тож зміна сценарію (новий хеш) підхопиться
    headers: { 'Cache-Control': 'public, max-age=300, s-maxage=31536000' },
  });
}

export const HEAD = GET;
