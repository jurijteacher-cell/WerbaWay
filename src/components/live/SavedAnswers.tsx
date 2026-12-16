'use client';

import { useEffect, useRef } from 'react';
import '@/components/lesson/lesson.css';
import type { BookPage } from '@/lib/pages/pages';
import { LessonPager } from '@/components/lesson/LessonPager';
import { composeAnswer } from '@/lib/answer-photos';
import { WA_HELLO_EVENT, WA_LIVE, WA_STATE_EVENT } from '@/lib/written-live';

/** pageKey → надіслана письмова відповідь (текст; фото лише рахуємо — їх видно в «Усі відповіді») */
export type SavedWritten = Record<string, { text: string; photos: number }>;

/**
 * Збережені відповіді учня — та сама «Дивитися учня» (вправи в режимі спостерігача), тільки стан
 * береться не наживо від учня, а з сервера (embed_state). Викладач гортає лекцію сам.
 *
 *   iframe вправи ──`ww-live-hello`{key}──▶ тут ──`ww-live-state`{s: store[key], full, saved}──▶ iframe
 */
export function SavedAnswers({
  slug,
  pages,
  store,
  written,
}: {
  slug: string;
  pages: BookPage[];
  store: Record<string, Record<string, unknown>>;
  written: SavedWritten;
}) {
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const d = e.data as { type?: string; key?: string } | null;
      if (!d || d.type !== 'ww-live-hello' || typeof d.key !== 'string') return;
      const frames = Array.from(stageRef.current?.querySelectorAll<HTMLIFrameElement>('iframe[data-ww-live]') ?? []);
      if (!frames.some((f) => f.contentWindow === e.source)) return;
      (e.source as Window).postMessage({ type: 'ww-live-state', s: store[d.key] ?? {}, full: true, saved: true }, window.location.origin);
    };
    const onHello = (e: Event) => {
      const key = (e as CustomEvent<{ key?: string }>).detail?.key;
      if (typeof key !== 'string' || !key.startsWith(WA_LIVE)) return;
      const pageKey = key.slice(WA_LIVE.length + slug.length + 1);
      const w = written[pageKey];
      const d = w ? { text: w.text, photos: [], sent: composeAnswer(w.text, []) } : null;
      // поле підписується в тому ж effect, що й шле hello — відповідаємо в наступному такті
      setTimeout(() => window.dispatchEvent(new CustomEvent(WA_STATE_EVENT, { detail: { key, d } })), 0);
    };
    window.addEventListener('message', onMessage);
    window.addEventListener(WA_HELLO_EVENT, onHello);
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener(WA_HELLO_EVENT, onHello);
    };
  }, [store, written, slug]);

  if (!pages.length) return <p className="ww-live-status">—</p>;
  return (
    <div className="ww-live-stage">
      <div ref={stageRef} className="ww-live-own" style={{ height: '80vh' }}>
        <div className="lp-root">
          <LessonPager slug={slug} pages={pages} initial={0} hasHomework={false} doneHref={null} watch onPage={() => undefined} />
        </div>
      </div>
    </div>
  );
}
