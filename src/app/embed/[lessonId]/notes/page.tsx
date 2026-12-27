import { notFound } from 'next/navigation';
import { contentExists, readContent } from '@/lib/pages/store';
import path from 'path';
import { GrammarNotes, type NotesSection } from '@/components/exercises/GrammarNotes';
import { localizeExercise } from '@/lib/content-locale';
import { getLocale } from '@/i18n/server';
import { contentFor } from '@/lib/editor/draft';

type Props = {
  params: { lessonId: string };
  searchParams?: { draft?: string; sec?: string };
};

export default async function EmbedNotesPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  const file = path.join(
    process.cwd(),
    'src/content/queue-published',
    `${path.basename(params.lessonId)}-notes.json`
  );
  if (!read(() => contentExists(file))) notFound();
  const raw = localizeExercise(
    `${path.basename(params.lessonId)}-notes.json`,
    JSON.parse(read(() => readContent(file))) as { sections?: NotesSection[] },
    getLocale()
  );
  const wanted = searchParams?.sec?.split(',').map((s) => s.trim()).filter(Boolean);
  const sections = (raw.sections ?? []).filter((s) => !wanted?.length || wanted.includes(s.id));
  if (!sections.length) notFound();
  return <GrammarNotes sections={sections} />;
}
