import { loadTrainer } from '@/lib/trainers';
import { KartyTrainer, type KartyData } from '@/components/trainers/KartyTrainer';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string } };

export default async function EmbedKartyPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  return <KartyTrainer data={read(() => loadTrainer<KartyData>(params.lessonId, 'karty'))} />;
}
