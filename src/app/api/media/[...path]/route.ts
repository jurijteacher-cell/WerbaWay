import { readFileSync, readdirSync, existsSync } from 'fs';
import path from 'path';
import { NextResponse, type NextRequest } from 'next/server';
import { AUDIO_BUCKET, exists, publicUrl, storage } from '@/lib/audio/generate';

/**
 * /media/<lesson>/<file>, якого немає в public/media/, переписується сюди (next.config → rewrites.fallback).
 * Дзеркало картинок і відео, згенерованих в ElevenLabs: src/content/media/<lesson>.json → { files: { "<lesson>/<file>": "<url>" } }.
 * Перший запит забирає файл із ElevenLabs (лише elevenlabsusercontent.com) у Supabase Storage (бакет audio, media/…),
 * далі — одразу редирект. Підписані адреси ElevenLabs живуть ~2 год, тому після деплою дзеркало треба «прогріти»:
 * /api/media/_warm?lesson=<id> (docs/LESSON_PROTOCOL_A0-A1.md §5.4).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const ROOT = path.join(process.cwd(), 'src/content/media');
const TYPES: Record<string, string> = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', mp4: 'video/mp4' };
const ALLOWED_HOST = /(^|\.)elevenlabsusercontent\.com$/;

type Spec = { lesson_id: string; files: Record<string, string> };

function specs(): Spec[] {
  if (!existsSync(ROOT)) return [];
  return readdirSync(ROOT)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(path.join(ROOT, f), 'utf8')) as Spec);
}

const key = (name: string) => `media/${name}`;

async function mirror(name: string, src: string): Promise<string> {
  const k = key(name);
  if (await exists(k)) return publicUrl(k)!;
  const u = new URL(src);
  if (u.protocol !== 'https:' || !ALLOWED_HOST.test(u.hostname)) throw new Error('source host not allowed');
  const r = await fetch(src, { cache: 'no-store' });
  if (!r.ok) throw new Error(`source ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  const ext = name.split('.').pop()!.toLowerCase();
  const { error } = await storage()!
    .from(AUDIO_BUCKET)
    .upload(k, buf, { contentType: TYPES[ext] ?? 'application/octet-stream', upsert: true, cacheControl: '31536000' });
  if (error) throw error;
  return publicUrl(k)!;
}

export async function GET(req: NextRequest, { params }: { params: { path: string[] } }) {
  const name = params.path.join('/');
  if (!storage()) return new NextResponse('Storage is not configured', { status: 503 });

  if (name === '_warm') {
    const lesson = req.nextUrl.searchParams.get('lesson');
    const out: { file: string; ok: boolean; error?: string }[] = [];
    for (const s of specs()) {
      if (lesson && s.lesson_id !== lesson) continue;
      for (const [file, src] of Object.entries(s.files)) {
        try {
          await mirror(file, src);
          out.push({ file, ok: true });
        } catch (e) {
          out.push({ file, ok: false, error: String((e as Error).message) });
        }
      }
    }
    return NextResponse.json({ ready: out.every((x) => x.ok), files: out }, { headers: { 'Cache-Control': 'no-store' } });
  }

  if (!/^[a-z0-9][a-z0-9/_-]*\.(webp|png|jpe?g|mp4)$/.test(name)) return new NextResponse('Not found', { status: 404 });
  const src = specs().find((s) => s.files[name])?.files[name];
  if (!src) return new NextResponse('Not found', { status: 404 });
  try {
    const url = await mirror(name, src);
    return NextResponse.redirect(url, { status: 302, headers: { 'Cache-Control': 'public, max-age=300, s-maxage=31536000' } });
  } catch (e) {
    console.error('[media]', name, e);
    return new NextResponse(`Media is not ready: ${(e as Error).message}`, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export const HEAD = GET;
