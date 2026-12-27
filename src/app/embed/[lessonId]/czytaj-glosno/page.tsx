import { loadTrainer } from '@/lib/trainers';
import { CzytajGlosno, type CzytajData } from '@/components/trainers/SmallTrainers';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string } };

export default async function EmbedCzytajGlosnoPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  return <CzytajGlosno data={read(() => loadTrainer<CzytajData>(params.lessonId, 'czytaj-glosno'))} />;
}
