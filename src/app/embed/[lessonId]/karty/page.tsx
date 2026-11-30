import { loadTrainer } from '@/lib/trainers';
import { KartyTrainer, type KartyData } from '@/components/trainers/KartyTrainer';

type Props = { params: { lessonId: string } };

export default function EmbedKartyPage({ params }: Props) {
  return <KartyTrainer data={loadTrainer<KartyData>(params.lessonId, 'karty')} />;
}
