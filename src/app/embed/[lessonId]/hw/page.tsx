import { notFound } from 'next/navigation';
import { getQueueBundle } from '@/content/queue-loader';
import { getLocale } from '@/i18n/server';
import { parseBlockIds } from '@/lib/block-ids';
import { HomeworkEmbed } from '@/components/exercises/HomeworkEmbed';

type Props = { params: { lessonId: string }; searchParams?: { blocks?: string; only?: string } };

export default function EmbedHwPage({ params, searchParams }: Props) {
  const bundle = getQueueBundle(params.lessonId, getLocale());
  if (!bundle) notFound();
  return <HomeworkEmbed data={bundle.hw} blockIds={parseBlockIds(searchParams?.blocks)} only={searchParams?.only} />;
}
