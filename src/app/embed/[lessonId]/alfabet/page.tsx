import { loadTrainer } from '@/lib/trainers';
import { AlfabetTrainer, type AlfabetData } from '@/components/trainers/AlfabetTrainer';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string } };

export default async function EmbedAlfabetPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  return <AlfabetTrainer data={read(() => loadTrainer<AlfabetData>(params.lessonId, 'alfabet'))} />;
}
