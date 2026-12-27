import { notFound } from 'next/navigation';
import { getQueueBundle } from '@/content/queue-loader';
import { getLocale } from '@/i18n/server';
import { PictureSet } from '@/components/exercises/PictureSet';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string } };

export default async function EmbedPicturesPage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  const bundle = read(() => getQueueBundle(params.lessonId, getLocale()));
  if (!bundle.pictures) notFound();
  const { pictures } = bundle;
  return (
    <PictureSet
      title={pictures.title}
      instructions={pictures.instructions}
      phrase_bank={pictures.phrase_bank}
      items={pictures.items}
    />
  );
}
