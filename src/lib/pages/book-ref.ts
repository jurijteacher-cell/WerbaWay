import { createHash } from 'crypto';
import type { BookPage } from './pages';

/** Підпис сторінок лекції: змінився текст, вправа чи поділ на сторінки — змінився й підпис */
export function bookSig(pages: BookPage[]): string {
  return createHash('sha256').update(JSON.stringify(pages)).digest('hex').slice(0, 12);
}

export type PageQuery = { p?: string; at?: string; ex?: string };

/** адреса вікна вправи без службових параметрів */
function exKey(src: string): string {
  const u = new URL(src, 'http://x');
  for (const k of ['s', 'lang', 'ww_watch', 'only']) u.searchParams.delete(k);
  const q = [...u.searchParams.entries()].map(([k, v]) => `${k}=${v}`).sort();
  return u.pathname + (q.length ? `?${q.join('&')}` : '');
}

/**
 * Яку сторінку відкрити: `at` — ключ сторінки (не зсувається, коли лекцію поділили інакше),
 * `ex` — адреса вікна вправи (так відкриває застаріла вкладка, див. stale-tab.ts), інакше `p` — номер з 1.
 */
export function pageIndexFrom(pages: BookPage[], q?: PageQuery): number {
  if (typeof q?.at === 'string') {
    const i = pages.findIndex((x) => x.key === q.at);
    if (i >= 0) return i;
  }
  if (typeof q?.ex === 'string' && q.ex.startsWith('/')) {
    try {
      const want = exKey(q.ex);
      const i = pages.findIndex((x) => x.blocks.some((b) => b.k === 'embed' && b.src.startsWith('/') && exKey(b.src) === want));
      if (i >= 0) return i;
    } catch {
      /* бита адреса — відкриваємо за номером */
    }
  }
  const p = Number(q?.p);
  return Number.isInteger(p) && p > 0 ? p - 1 : 0;
}
