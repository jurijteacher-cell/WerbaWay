import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadPage } from '@/lib/pages/pages';
import { getLocale } from '@/i18n/server';
import { sharedSlug } from '@/lib/share';
import { LessonView } from '@/components/lesson/LessonView';
import { PublicBar } from '../PublicBar';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function SharedHomework({ params, searchParams }: { params: { token: string }; searchParams?: { p?: string } }) {
  await syncContent();
  const p = Number(searchParams?.p);
  const slug = await sharedSlug(params.token);
  const page = slug ? loadPage(slug, getLocale()) : null;
  if (!page || !page.hasHomework) notFound();
  return (
    <>
      <PublicBar token={params.token} />
      <LessonView page={page} mode="homework" pageIndex={Number.isFinite(p) && p > 0 ? p - 1 : 0} hw={null} publicBase={`/s/${params.token}`} />
    </>
  );
}
