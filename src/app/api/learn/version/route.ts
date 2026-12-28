import { NextResponse } from 'next/server';
import { buildHomeworkPages, buildPages, loadPage } from '@/lib/pages/pages';
import { bookSig } from '@/lib/pages/book-ref';
import { lessonSlugOf } from '@/lib/live/protocol';
import { sharedSlug } from '@/lib/share';
import { getLocale } from '@/i18n/server';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

/** Підпис чинної версії лекції (`path` — /learn/<slug>[/hw] або /s/<токен>[/hw]): відкрита вкладка звіряє з ним свою */
export async function GET(req: Request) {
  await syncContent();
  const path = new URL(req.url).searchParams.get('path') ?? '';
  const token = /^\/s\/([A-Za-z0-9_-]{8,40})(\/hw)?\/?$/.exec(path)?.[1];
  const slug = token ? await sharedSlug(token) : lessonSlugOf(path);
  const page = slug ? loadPage(slug, getLocale()) : null;
  if (!page) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const pages = /\/hw\/?$/.test(path) ? buildHomeworkPages(page) : buildPages(page);
  return NextResponse.json({ sig: bookSig(pages) }, { headers: { 'cache-control': 'no-store' } });
}
