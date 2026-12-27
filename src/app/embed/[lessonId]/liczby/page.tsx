import { loadTrainer } from '@/lib/trainers';
import { Liczby, type LiczbyData } from '@/components/trainers/SmallTrainers';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string } };

export default async function EmbedLiczbyPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  return <Liczby data={read(() => loadTrainer<LiczbyData>(params.lessonId, 'liczby'))} />;
}
