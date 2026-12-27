import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireTeacher } from '@/app/teacher/results/requireTeacher';
import { LessonView } from '@/components/lesson/LessonView';
import { getLocale, t } from '@/i18n/server';
import { loadDraftFiles } from '@/lib/editor/draft';
import { SLUG_RE } from '@/lib/editor/server';
import { buildHomeworkPages, buildPages, loadPage, type BookPage } from '@/lib/pages/pages';
import { syncContent, withDraft } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Перегляд чернетки — Werba Way' };

/** Вікна вправ цієї сторінки теж мають показувати чернетку */
function drafted(book: BookPage[], slug: string): BookPage[] {
  const src = (s: string) => (s.startsWith('/') ? `${s}${s.includes('?') ? '&' : '?'}draft=${slug}` : s);
  return book.map((p) => ({ ...p, url: src(p.url), blocks: p.blocks.map((b) => (b.k === 'embed' ? { ...b, src: src(b.src) } : b)) }));
}

/** Чернетка очима учня */
export default async function PreviewPage({ params, searchParams }: { params: { slug: string }; searchParams: { hw?: string } }) {
  const { slug } = params;
  if (!SLUG_RE.test(slug)) notFound();
  await requireTeacher(`/teacher/editor/${slug}/preview`);
  await syncContent();
  const files = await loadDraftFiles(slug);
  const hw = !!searchParams.hw;
  const got = withDraft(files, () => {
    const page = loadPage(slug, getLocale());
    return page && { page, book: drafted(hw ? buildHomeworkPages(page) : buildPages(page), slug) };
  });
  if (!got) notFound();
  const base = `/teacher/editor/${slug}/preview`;
  return (
    <>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3">
        <Link href={`/teacher/editor/${slug}`} className="ww-btn ww-btn-accent ww-btn-sm">← {t('Назад до редагування')}</Link>
        {got.page.hasHomework && (
          <Link href={hw ? base : `${base}?hw=1`} className="ww-btn ww-btn-secondary ww-btn-sm">{hw ? t('Лекція') : t('Домашка')}</Link>
        )}
        <span className="text-sm text-paper-muted">{files ? t('Так лекцію побачить учень після публікації.') : t('Змін немає: це опублікована лекція.')}</span>
      </div>
      {got.book.length > 0 || got.page.hasHomework ? (
        <LessonView key={hw ? 'hw' : 'lecture'} page={got.page} book={got.book} mode={hw ? 'homework' : 'lecture'} publicBase={base} hideHomeworkLink />
      ) : (
        <p className="mx-auto max-w-6xl px-4 py-14 text-paper-muted">{t('Лекція ще порожня.')}</p>
      )}
    </>
  );
}
