import { NextResponse, type NextRequest } from 'next/server';
import { DAILY_LIMIT, checkAudio, ensureAudio, exists, pool, publicUrl, storage } from '@/lib/audio/generate';
import { MAX_CHARS_PER_FILE, findFile, loadScripts, resolveFile } from '@/lib/audio/scripts';

/**
 * /audio/<file>.mp3, якого немає в public/audio/, переписується сюди (next.config → rewrites.fallback).
 * Файл описаний у src/content/audio/*.json → генеруємо в Gemini TTS один раз, кладемо в Supabase
 * Storage (бакет `audio`, публічний) і перенаправляємо туди. Наступні запити — одразу редирект.
 *
 * /api/audio/_status?lesson=<id> — що описано, що вже згенеровано.
 * /api/audio/_warm?lesson=<id> — згенерувати решту; /api/audio/_check?lesson=<id> — що чути в готових записах.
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

  // /api/audio/_warm?lesson=<id> — згенерувати всі ще не готові файли уроку (по 3 паралельно, ≤ 240 с;
  // не встигло — remaining > 0, викликати ще раз). Для тренажерів A0–A1 після деплою (docs/AUDIO_SITE.md).
  if (name === '_warm') {
    const lesson = req.nextUrl.searchParams.get('lesson');
    if (!lesson) return NextResponse.json({ error: 'lesson required' }, { status: 400 });
    const todo: ReturnType<typeof resolveFile>[] = [];
    let ready = 0;
    for (const s of loadScripts()) {
      if (s.lesson_id !== lesson) continue;
      for (const n of Object.keys(s.files)) {
        const f = resolveFile(s, n);
        if (await exists(f.key)) ready++;
        else if (f.chars <= MAX_CHARS_PER_FILE) todo.push(f);
      }
    }
    const t0 = Date.now();
    const made: string[] = [];
    let limited = false;
    const failed: { file: string; error: string }[] = [];
    const worker = async () => {
      while (!limited && todo.length && Date.now() - t0 < 240_000) {
        const f = todo.shift()!;
        try {
          await ensureAudio(f);
          made.push(f.name);
        } catch (e) {
          const error = String((e as Error).message);
          failed.push({ file: f.name, error: error.slice(0, 300) });
          if (DAILY_LIMIT.test(error)) limited = true;
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    return NextResponse.json(
      { lesson, ready_before: ready, generated: made.length, daily_limit: limited, failed, remaining: todo.length + failed.length },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // /api/audio/_check?lesson=<id> — розпізнати готові записи й показати ті, де чути не те, що в сценарії.
  // Лише записи Gemini; файл перевіряється один раз, далі — збережений результат.
  if (name === '_check') {
    const lesson = req.nextUrl.searchParams.get('lesson');
    if (!lesson) return NextResponse.json({ error: 'lesson required' }, { status: 400 });
    const files = loadScripts()
      .filter((s) => s.lesson_id === lesson)
      .flatMap((s) => Object.keys(s.files).map((n) => resolveFile(s, n)))
      .filter((f) => !f.readyBefore);
    const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const failed: { file: string; error: string }[] = [];
    const done = await pool(files, 4, async (f) => {
      try {
        if (!(await exists(f.key))) return null;
        return { file: f.name, ...(await checkAudio(f)) };
      } catch (e) {
        failed.push({ file: f.name, error: String((e as Error).message).slice(0, 200) });
        return null;
      }
    });
    const checked = done.filter((x) => x !== null);
    return NextResponse.json(
      { lesson, checked: checked.length, failed, differs: checked.filter((x) => norm(x.expected) !== norm(x.heard)) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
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

  try {
    const url = (await exists(f.key)) ? publicUrl(f.key)! : await ensureAudio(f);
    return NextResponse.redirect(url, {
      status: 302,
      // кеш CDN Vercel чиститься при кожному деплої, тож зміна сценарію (новий хеш) підхопиться
      headers: { 'Cache-Control': 'public, max-age=300, s-maxage=31536000' },
    });
  } catch (e) {
    console.error('[audio]', name, e);
    return new NextResponse(`Audio is not ready: ${(e as Error).message}`, {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' },
    });
  }
}

export const HEAD = GET;
