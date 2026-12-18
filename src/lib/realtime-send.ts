import type { RealtimeChannel } from '@supabase/supabase-js';

/** довше за власний тайм-аут supabase-js (10 с): той спрацьовує першим, якщо підписка на відповідь ще жива */
const SEND_TIMEOUT_MS = 12_000;

/**
 * channel.send() з гарантованим кінцем.
 *
 * З ack: true supabase-js чекає відповіді сервера. Якщо зв'язок обірвався, а канал тим часом
 * перестворили (removeChannel), supabase-js стирає підписку на цю відповідь — і send() не
 * завершується НІКОЛИ: ні 'ok', ні тайм-ауту. Наші черги відправки (усе по порядку) ставали за ним
 * назавжди, і після перепідключення нічого не доходило до оновлення сторінки (Юра, 18.12).
 */
export function sendWithTimeout(ch: RealtimeChannel, args: Parameters<RealtimeChannel['send']>[0]): Promise<string> {
  return new Promise((resolve) => {
    const id = setTimeout(() => resolve('timed out'), SEND_TIMEOUT_MS);
    ch.send(args).then(
      (r) => {
        clearTimeout(id);
        resolve(r);
      },
      () => {
        clearTimeout(id);
        resolve('error');
      }
    );
  });
}

/** Черга відправки, своя для кожного каналу: новий канал не чекає того, що застрягло в старому. */
export function queueFor(q: { ch: RealtimeChannel | null; p: Promise<unknown> }, ch: RealtimeChannel): Promise<unknown> {
  return q.ch === ch ? q.p : Promise.resolve();
}
