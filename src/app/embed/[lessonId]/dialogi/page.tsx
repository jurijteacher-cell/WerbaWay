import { loadTrainer } from '@/lib/trainers';
import { Dialogi, type DialogiData } from '@/components/trainers/SmallTrainers';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string } };

export default async function EmbedDialogiPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  return <Dialogi data={read(() => loadTrainer<DialogiData>(params.lessonId, 'dialogi'))} />;
}
