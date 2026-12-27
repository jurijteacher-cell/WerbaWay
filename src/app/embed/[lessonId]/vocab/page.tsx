import { notFound } from 'next/navigation';
import { getQueueBundle } from '@/content/queue-loader';
import { getLocale } from '@/i18n/server';
import { VocabCards } from '@/components/exercises/VocabCards';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string } };

export default async function EmbedVocabPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  const bundle = read(() => getQueueBundle(params.lessonId, getLocale()));
  if (!bundle.vocab) notFound();
  const { vocab } = bundle;
  return (
    <VocabCards
      title={vocab.title}
      instructions={vocab.instructions}
      items={vocab.items}
      groups={vocab.groups}
      lessonId={params.lessonId}
    />
  );
}
