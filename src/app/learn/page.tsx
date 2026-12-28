import Link from 'next/link';
import { PencilLine } from 'lucide-react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { groupByCourse, listPages, numberCourses } from '@/lib/pages/pages';
import { applyCourseOverrides } from '@/lib/pages/course';
import { getLocale, t } from '@/i18n/server';
import { canSee, getAccess } from '@/lib/pages/access';
import { LearnCategories, type LearnCategory } from '@/components/lesson/LearnCategories';
import { CourseGroup } from '@/components/lesson/CourseGroup';
import { CATEGORIES, categoryOf, type CategoryId } from '@/lib/pages/categories';
import { isWritingModule } from '@/lib/dictation';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

export default async function LearnIndex({ searchParams }: { searchParams?: { cat?: string } }) {
  await syncContent();
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?next=/learn');

  const access = await getAccess(supabase, user.id);
  // лекції, які викладач почав правити й ще не опублікував
  const drafts = access.isTeacher
    ? (((await supabase.from('lecture_drafts').select('slug, title').order('updated_at', { ascending: false }).limit(12)).data ?? []) as { slug: string; title: string }[])
    : [];
  // номери уроків — після перенесень і кошика, до фільтра доступу: в учня ті самі номери, що й у викладача
  const visible = numberCourses(
    applyCourseOverrides(listPages(getLocale()), access.courses).filter((p) => !access.trashed.has(p.slug))
  ).filter((p) => canSee(p, access));
  // особисті лекції (`personal: true`) — поза категоріями: учень бачить їх окремо, викладач — у картці учня й пошуку
  // диктанти — окремий розділ «Письмо» (/writing)
  const pages = visible.filter((p) => !p.personal && !isWritingModule(p.module));
  const personal = access.isTeacher ? [] : visible.filter((p) => p.personal);
  // по курсах: де більше лекцій — вище
  const groups = groupByCourse(pages);
  // усі категорії — для кнопки «Перенести» (лише викладач; кошик не рахуємо)
  const courseOptions = access.isTeacher ? groups.map((g) => ({ code: g.code, title: g.title })) : [];
  // категорії: A0 → B2, далі спеціальні задачі; порожні не показуємо
  const categories: LearnCategory[] = CATEGORIES.map((c) => ({
    ...c,
    groups: groups
      .filter((g) => categoryOf(g.code, g.pages.map((p) => p.level)) === c.id)
      .map((g) => ({
        code: g.code,
        title: g.title,
        pages: g.pages.map((p) => ({ slug: p.slug, title: p.title, icon: p.icon, cover: p.cover, level: p.level, number: p.number })),
      })),
  })).filter((c) => c.groups.length > 0);
  const initial = categories.some((c) => c.id === searchParams?.cat) ? (searchParams?.cat as CategoryId) : null;
  return (
    <main className="mx-auto max-w-5xl px-4 py-14">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="font-display text-4xl text-paper">{t("Курс")}</h1>
        {access.isTeacher && (
          <div className="flex flex-wrap gap-2">
            <Link href="/teacher/editor/new" className="ww-btn ww-btn-accent ww-btn-sm">
              ＋ {t('Нова лекція')}
            </Link>
            <Link href="/teacher/trash" className="ww-btn ww-btn-ghost ww-btn-sm">
              🗑 {t("Кошик")}
              {access.trashed.size > 0 && ` (${access.trashed.size})`}
            </Link>
          </div>
        )}
      </div>
      <p className="mb-8 text-paper-muted">{t("Лекції з текстами, вправами й домашкою.")}</p>
      {drafts.length > 0 && (
        <section className="mb-10" aria-label={t('Чернетки')}>
          <h2 className="ww-label mb-2">{t('Чернетки')}</h2>
          <div className="flex flex-wrap gap-2">
            {drafts.map((d) => (
              <Link key={d.slug} href={`/teacher/editor/${d.slug}`} prefetch={false} className="ww-btn ww-btn-secondary ww-btn-sm">
                <PencilLine size={14} aria-hidden /> {d.title || t('Без назви')}
              </Link>
            ))}
          </div>
        </section>
      )}
      {visible.length === 0 && (
        <p className="text-paper-muted">{t("Тут з’являться лекції, щойно викладач відкриє тобі курс.")}</p>
      )}
      {personal.length > 0 && (
        <CourseGroup
          id="personal"
          title={t('Для тебе')}
          pages={personal.map((p) => ({ slug: p.slug, title: p.title, icon: p.icon, cover: p.cover, level: p.level }))}
        />
      )}
      <LearnCategories
        categories={categories}
        initial={initial}
        canShare={access.isTeacher}
        courseOptions={courseOptions}
      />
    </main>
  );
}
