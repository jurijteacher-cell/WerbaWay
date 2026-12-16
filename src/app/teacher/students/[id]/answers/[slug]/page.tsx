import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireTeacher } from '@/app/teacher/results/requireTeacher';
import { buildHomeworkPages, buildPages, loadPage } from '@/lib/pages/pages';
import { getLocale, t } from '@/i18n/server';
import { SavedAnswers, type SavedWritten } from '@/components/live/SavedAnswers';
import { splitAnswer } from '@/lib/answer-photos';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Збережені відповіді учня в лекції чи домашці — будь-коли, не лише поки учень онлайн.
 * Вправи відкриваються в режимі спостерігача (?ww_watch=1), стан береться з embed_state
 * (те, що учень вписав, на будь-якому пристрої). Письмові відповіді — надіслані (embed_attempts, embed=lecture).
 */
export default async function StudentAnswersPage({ params, searchParams }: { params: { id: string; slug: string }; searchParams: { hw?: string } }) {
  const hw = searchParams.hw === '1';
  const supabase = await requireTeacher(`/teacher/students/${params.id}/answers/${params.slug}${hw ? '?hw=1' : ''}`);
  if (!UUID.test(params.id) || !SLUG.test(params.slug)) notFound();
  const page = loadPage(params.slug, getLocale());
  if (!page) notFound();

  const [{ data: profile }, { data: rows, error: stateErr }, { data: embeds }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, role').eq('id', params.id).maybeSingle(),
    supabase.from('embed_state').select('embed_key, scope, data, t').eq('student_id', params.id).eq('lesson_id', params.slug).limit(2000),
    supabase.from('embed_students').select('id').eq('user_id', params.id),
  ]);
  if (!profile || profile.role === 'teacher') notFound();
  const name = (profile.full_name as string) || t('Учень');

  const store: Record<string, Record<string, unknown>> = {};
  let lastT = 0;
  for (const r of rows ?? []) {
    const k = r.embed_key as string;
    (store[k] ??= {})[r.scope as string] = r.data;
    lastT = Math.max(lastT, Number(r.t));
  }

  // надіслані письмові відповіді в лекції: остання на кожну сторінку
  const written: SavedWritten = {};
  const ids = (embeds ?? []).map((e) => e.id as string);
  if (ids.length) {
    const { data: wa } = await supabase
      .from('embed_attempts')
      .select('block_id, answer, created_at')
      .in('student_id', ids)
      .eq('lesson_id', params.slug)
      .eq('embed', 'lecture')
      .order('created_at', { ascending: true })
      .limit(500);
    for (const a of wa ?? []) {
      if (!a.block_id) continue;
      const { text, photos } = splitAnswer(a.answer as string);
      written[a.block_id as string] = { text, photos: photos.length };
    }
  }

  const pages = hw ? buildHomeworkPages(page) : buildPages(page);
  const base = `/teacher/students/${params.id}/answers/${params.slug}`;
  const fmt = (ms: number) =>
    new Date(ms).toLocaleString('uk-UA', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-5">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={`/teacher/students/${params.id}#topic-${params.slug}`} className="text-sm text-paper-muted hover:text-gold">
          {t('← Картка учня')}
        </Link>
        <span className="text-paper-muted" aria-hidden="true">
          ·
        </span>
        <h1 className="font-display text-lg text-paper">
          {name}: {page.meta.title}
        </h1>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <Link href={base} className={`ww-btn ww-btn-sm ${hw ? 'ww-btn-secondary' : 'ww-btn-primary'}`}>
          {t('Лекція')}
        </Link>
        {page.hasHomework && (
          <Link href={`${base}?hw=1`} className={`ww-btn ww-btn-sm ${hw ? 'ww-btn-primary' : 'ww-btn-secondary'}`}>
            {t('Домашка')}
          </Link>
        )}
        <Link href={`/teacher/students/${params.id}/watch`} className="ww-btn ww-btn-sm ww-btn-secondary">
          {t('👁 Наживо')}
        </Link>
        <span className="text-paper-muted">
          {stateErr
            ? t('Сховище відповідей ще не ввімкнено в базі.')
            : lastT
              ? t('Збережені відповіді учня · востаннє {d}', { d: fmt(lastT) })
              : t('Учень ще нічого не вписав у вправи цієї лекції (або робив це до 16.12 на іншому пристрої).')}
        </span>
      </div>
      <SavedAnswers slug={page.meta.slug} pages={pages} store={store} written={written} />
    </main>
  );
}
