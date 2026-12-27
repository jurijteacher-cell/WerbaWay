import { notFound } from 'next/navigation';
import { requireTeacher } from '@/app/teacher/results/requireTeacher';
import { EditorLoader } from '@/components/editor/EditorLoader';
import { SLUG_RE, openLesson } from '@/lib/editor/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Редактор лекції — Werba Way' };

/** Редактор лекції (docs/LECTURE_EDITOR.md): чернетка зберігається сама, учні бачать зміни після «Опублікувати» */
export default async function EditorPage({ params }: { params: { slug: string } }) {
  if (!SLUG_RE.test(params.slug)) notFound();
  const supabase = await requireTeacher(`/teacher/editor/${params.slug}`);
  const data = await openLesson(supabase, params.slug);
  if (!data) notFound();
  return <EditorLoader data={data} />;
}
