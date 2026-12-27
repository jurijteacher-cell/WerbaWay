import { loadTrainer } from '@/lib/trainers';
import { Czytanie, type CzytanieData } from '@/components/trainers/SmallTrainers';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string } };

export default async function EmbedCzytaniePage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  return <Czytanie data={read(() => loadTrainer<CzytanieData>(params.lessonId, 'czytanie'))} />;
}
