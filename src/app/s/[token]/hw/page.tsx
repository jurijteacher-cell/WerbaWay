import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadPage } from '@/lib/pages/pages';
import { getLocale } from '@/i18n/server';
import { sharedSlug } from '@/lib/share';
import type { PageQuery } from '@/lib/pages/book-ref';
import { LessonView } from '@/components/lesson/LessonView';
import { PublicBar } from '../PublicBar';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function SharedHomework({ params, searchParams }: { params: { token: string }; searchParams?: PageQuery }) {
  await syncContent();
  const slug = await sharedSlug(params.token);
  const page = slug ? loadPage(slug, getLocale()) : null;
  if (!page || !page.hasHomework) notFound();
  return (
    <>
      <PublicBar token={params.token} />
      <LessonView page={page} mode="homework" query={searchParams} hw={null} publicBase={`/s/${params.token}`} />
    </>
  );
}
