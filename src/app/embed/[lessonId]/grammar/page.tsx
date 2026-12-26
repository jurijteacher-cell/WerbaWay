import { notFound } from 'next/navigation';
import { getQueueGrammar } from '@/content/queue-loader';
import { getLocale } from '@/i18n/server';
import { GrammarPyramid } from '@/components/exercises/GrammarPyramid';
import { parseBlockIds } from '@/lib/block-ids';

type Props = {
  params: { lessonId: string };
  searchParams?: { blocks?: string; only?: string };
};

export default function EmbedGrammarPage({ params, searchParams }: Props) {
  const grammar = getQueueGrammar(params.lessonId, getLocale());
  if (!grammar) notFound();
  const blockIds = parseBlockIds(searchParams?.blocks);
  return <GrammarPyramid data={grammar} blockIds={blockIds} only={searchParams?.only} />;
}
