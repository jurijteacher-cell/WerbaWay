import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { groupByCourse, listPages, numberCourses } from '@/lib/pages/pages';
import { applyCourseOverrides } from '@/lib/pages/course';
import { canSee, getAccess } from '@/lib/pages/access';
import { getLocale, t } from '@/i18n/server';
import { CourseGroup } from '@/components/lesson/CourseGroup';
import { isWritingModule } from '@/lib/dictation';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Pisanie — Werba Way' };

/** «Письмо»: курси диктантів (module: pl-pisanie-…). Учень бачить лише ті, які відкрив викладач — docs/WRITING.md */
export default async function WritingPage() {
  await syncContent();
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?next=/writing');

  const access = await getAccess(supabase, user.id);
  const pages = numberCourses(applyCourseOverrides(listPages(getLocale()), access.courses).filter((p) => !access.trashed.has(p.slug))).filter(
    (p) => isWritingModule(p.module) && canSee(p, access)
  );
  return (
    <main className="mx-auto max-w-5xl px-4 py-14">
      <p className="ww-label">Werba Way</p>
      <h1 className="mb-2 font-display text-4xl text-paper">{t('Письмо')}</h1>
      <p className="mb-8 max-w-2xl text-paper-muted">
        {t('Диктанти: слухай і записуй. Кожне слово перевіряється окремо, а слова з помилками повертаються.')}
      </p>
      {pages.length === 0 && <p className="text-paper-muted">{t('Диктанти з’являться тут, щойно викладач відкриє тобі цей курс.')}</p>}
      {groupByCourse(pages).map((g) => (
        <CourseGroup
          key={g.code}
          id={`course-${g.code}`}
          title={g.title}
          canShare={access.isTeacher}
          pages={g.pages.map((p) => ({ slug: p.slug, title: p.title, icon: p.icon, cover: p.cover, level: p.level, number: p.number }))}
        />
      ))}
    </main>
  );
}
