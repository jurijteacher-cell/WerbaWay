import { notFound } from 'next/navigation';
import { loadTrainer } from '@/lib/trainers';
import { Dictation } from '@/components/exercises/Dictation';
import type { DictData } from '@/lib/dictation';
import { windowBlockIds } from '@/lib/pages/exercise-blocks';
import { contentFor } from '@/lib/editor/draft';

type Props = { params: { lessonId: string }; searchParams?: { draft?: string; blocks?: string; only?: string } };

/** Диктант (розділ «Письмо»): одна вправа з {lesson_id}-pisanie.json */
export default async function EmbedPisaniePage({ params, searchParams }: Props) {
  const read = await contentFor(searchParams?.draft);
  const data = read(() => loadTrainer<DictData>(params.lessonId, 'pisanie'));
  const ids = windowBlockIds(`/embed/x/pisanie?${new URLSearchParams({ blocks: searchParams?.blocks ?? '', only: searchParams?.only ?? '' })}`);
  const blocks = data.blocks.filter((b) => !ids || ids.includes(b.block_id));
  if (!blocks.length) notFound();
  return blocks.map((b) => <Dictation key={b.block_id} data={data} block={b} />);
}
