import { notFound } from 'next/navigation';
import { getQueueBundle } from '@/content/queue-loader';
import { getLocale } from '@/i18n/server';
import { FlipTask } from '@/components/exercises/FlipTask';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string } };

export default async function EmbedCommTasksPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  const bundle = read(() => getQueueBundle(params.lessonId, getLocale()));
  if (!bundle.commTasks) notFound();
  const { commTasks } = bundle;
  return (
    <FlipTask
      title={commTasks.title}
      instructions={commTasks.instructions}
      instructionsUk={commTasks.instructions_uk}
      items={commTasks.items}
    />
  );
}
