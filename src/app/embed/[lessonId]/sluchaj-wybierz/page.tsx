import { loadTrainer } from '@/lib/trainers';
import { SluchajWybierz, type SluchajData } from '@/components/trainers/SmallTrainers';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string } };

export default async function EmbedSluchajWybierzPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  return <SluchajWybierz data={read(() => loadTrainer<SluchajData>(params.lessonId, 'sluchaj-wybierz'))} />;
}
