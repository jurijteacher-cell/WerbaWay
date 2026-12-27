import { notFound } from 'next/navigation';
import { getQueueBundle } from '@/content/queue-loader';
import { getLocale } from '@/i18n/server';
import { parseBlockIds } from '@/lib/block-ids';
import { HomeworkEmbed } from '@/components/exercises/HomeworkEmbed';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string; blocks?: string; only?: string } };

export default async function EmbedHwPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  const bundle = read(() => getQueueBundle(params.lessonId, getLocale()));
  if (!bundle.hw) notFound();
  return <HomeworkEmbed data={bundle.hw} blockIds={parseBlockIds(searchParams?.blocks)} only={searchParams?.only} />;
}
