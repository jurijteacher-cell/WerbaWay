import { notFound } from 'next/navigation';
import { contentExists } from '@/lib/pages/store';
import path from 'path';
import { PlacementTest } from '@/components/exercises/PlacementTest';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string } };

export default async function EmbedPlacementPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  const file = path.join(
    process.cwd(),
    'src/content/queue-published',
    `${params.lessonId}-test.json`
  );
  if (!read(() => contentExists(file))) notFound();
  return <PlacementTest lessonId={params.lessonId} />;
}
