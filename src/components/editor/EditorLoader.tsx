'use client';

import dynamic from 'next/dynamic';
import type { EditorData } from '@/lib/editor/server';

const Loading = () => (
  <main className="mx-auto max-w-5xl px-4 py-14" aria-busy="true">
    <div className="h-40 animate-pulse rounded-2xl bg-ink-soft" />
    <div className="mt-6 h-10 w-2/3 animate-pulse rounded-xl bg-ink-soft" />
    <div className="mt-6 h-64 animate-pulse rounded-2xl bg-ink-soft" />
  </main>
);

/** Поля з текстом живуть у браузері, тож на сервері редактор не малюємо */
const Editor = dynamic(() => import('./LectureEditor'), { ssr: false, loading: Loading });

export function EditorLoader({ data }: { data: EditorData }) {
  return <Editor data={data} />;
}
