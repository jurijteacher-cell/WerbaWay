import { notFound } from 'next/navigation';
import { getQueueBundle } from '@/content/queue-loader';
import { getLocale } from '@/i18n/server';
import { GrammarBoard } from '@/components/exercises/GrammarBoard';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string } };

/** Interactive grammar-board: cards with mini-tasks. */
export default async function EmbedGrammarBoardPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  const bundle = read(() => getQueueBundle(params.lessonId, getLocale()));
  if (!bundle.grammarBoard) notFound();
  return <GrammarBoard data={bundle.grammarBoard} />;
}
