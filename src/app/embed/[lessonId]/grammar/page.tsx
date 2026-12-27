import { notFound } from 'next/navigation';
import { getQueueGrammar } from '@/content/queue-loader';
import { getLocale } from '@/i18n/server';
import { GrammarPyramid } from '@/components/exercises/GrammarPyramid';
import { parseBlockIds } from '@/lib/block-ids';
import { contentFor } from '@/lib/editor/draft';

type Props = {
  params: { lessonId: string };
  searchParams?: { draft?: string; blocks?: string; only?: string };
};

export default async function EmbedGrammarPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  const grammar = read(() => getQueueGrammar(params.lessonId, getLocale()));
  if (!grammar) notFound();
  const blockIds = parseBlockIds(searchParams?.blocks);
  return <GrammarPyramid data={grammar} blockIds={blockIds} only={searchParams?.only} />;
}
