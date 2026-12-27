import { requireTeacher } from '@/app/teacher/results/requireTeacher';
import { NewLesson } from '@/components/editor/NewLesson';
import { t } from '@/i18n/server';
import { courseList } from '@/lib/editor/server';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Нова лекція — Werba Way' };

export default async function NewLessonPage({ searchParams }: { searchParams: { course?: string } }) {
  const supabase = await requireTeacher('/teacher/editor/new');
  await syncContent();
  const courses = (await courseList(supabase)).map((c) => ({
    code: c.code,
    title: c.title,
    level: c.level,
    next: Math.floor(Math.max(0, ...c.lessons.map((l) => l.order))) + 1,
  }));
  return (
    <main className="mx-auto max-w-xl px-4 py-14">
      <h1 className="mb-6 font-display text-4xl text-paper">{t('Нова лекція')}</h1>
      <NewLesson courses={courses} initial={searchParams.course} />
    </main>
  );
}
