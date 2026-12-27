import { notFound } from 'next/navigation';
import { contentExists, readContent } from '@/lib/pages/store';
import path from 'path';
import { GrammarSlides } from '@/components/exercises/GrammarSlides';
import { localizeExercise } from '@/lib/content-locale';
import { getLocale } from '@/i18n/server';
import { contentFor } from '@/lib/editor/draft';

type Props = {
  params: { lessonId: string };
  searchParams?: { draft?: string; part?: string };
};

export default async function EmbedSlidesPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  const file = path.join(
    process.cwd(),
    'src/content/queue-published',
    `${params.lessonId}-slides.json`
  );
  if (!read(() => contentExists(file))) notFound();
  const raw = localizeExercise(`${params.lessonId}-slides.json`, JSON.parse(read(() => readContent(file))), getLocale());
  const partRaw = searchParams?.part;
  const part = partRaw != null && partRaw !== '' ? Number(partRaw) : undefined;
  return (
    <GrammarSlides
      title={raw.title ?? 'Slajdy'}
      slides={raw.slides ?? []}
      part={Number.isFinite(part) ? part : undefined}
    />
  );
}
