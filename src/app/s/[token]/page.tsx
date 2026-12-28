import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadPage } from '@/lib/pages/pages';
import { getLocale } from '@/i18n/server';
import { sharedSlug } from '@/lib/share';
import type { PageQuery } from '@/lib/pages/book-ref';
import { LessonView } from '@/components/lesson/LessonView';
import { PublicBar } from './PublicBar';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { token: string } }): Promise<Metadata> {
  await syncContent();
  const slug = await sharedSlug(params.token);
  const page = slug ? loadPage(slug, getLocale()) : null;
  return { title: page ? `${page.meta.title} — Werba Way` : 'Werba Way', robots: { index: false, follow: false } };
}

/** Лекція за публічним посиланням: без входу, без меню сайту */
export default async function SharedLecture({ params, searchParams }: { params: { token: string }; searchParams?: PageQuery }) {
  await syncContent();
  const slug = await sharedSlug(params.token, true);
  const page = slug ? loadPage(slug, getLocale()) : null;
  if (!page) notFound();
  return (
    <>
      <PublicBar token={params.token} />
      <LessonView page={page} mode="lecture" query={searchParams} publicBase={`/s/${params.token}`} />
    </>
  );
}
