import { readFileSync, readdirSync, existsSync } from 'fs';
import path from 'path';
import { NextResponse, type NextRequest } from 'next/server';
import { exists, publicUrl } from '@/lib/audio/generate';

/**
 * /media/<lesson>/<file>, якого немає в public/media/, переписується сюди (next.config → rewrites.fallback).
 * Картинки й відео карток, які вже лежать у Supabase Storage (бакет audio, media/…); перелік дозволених файлів —
 * src/content/media/<lesson>.json → { files: ["<lesson>/<file>"] }. Нові картинки кладемо прямо в public/media/.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ROOT = path.join(process.cwd(), 'src/content/media');
type Spec = { lesson_id: string; files: string[] };

function specs(): Spec[] {
  if (!existsSync(ROOT)) return [];
  return readdirSync(ROOT)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(path.join(ROOT, f), 'utf8')) as Spec);
}

export async function GET(_req: NextRequest, { params }: { params: { path: string[] } }) {
  const name = params.path.join('/');
  const key = `media/${name}`;
  const known = /^[a-z0-9][a-z0-9/_-]*\.(webp|png|jpe?g|mp4)$/.test(name) && specs().some((s) => s.files.includes(name));
  if (!known || !(await exists(key))) return new NextResponse('Not found', { status: 404 });
  return NextResponse.redirect(publicUrl(key)!, { status: 302, headers: { 'Cache-Control': 'public, max-age=300, s-maxage=31536000' } });
}

export const HEAD = GET;
