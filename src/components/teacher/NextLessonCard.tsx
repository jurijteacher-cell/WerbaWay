'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useT } from '@/i18n/client';
import { createClient } from '@/lib/supabase/client';
import { sendDock } from '@/lib/board/dock-send';
import type { ChatRow } from '@/lib/dock/protocol';
import type { NextLesson } from '@/lib/lesson-timeline';

/**
 * «Наступна рекомендована лекція» в картці учня: за порядком курсу після останньої пройденої теми.
 * Один клік «Задати» — лекція відкривається в «Курсі» учня і йому приходить повідомлення в чат.
 */
export function NextLessonCard({ studentId, next, granted }: { studentId: string; next: NextLesson; granted: boolean }) {
  const t = useT();
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'err'>('idle');
  const pct = next.after?.pct ?? 0;
  const ready = pct >= 60;

  async function assign() {
    setState('busy');
    try {
      const r = await fetch('/api/teacher/assign-lesson', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, slug: next.slug }),
      });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; chat?: ChatRow | null };
      if (!r.ok || !j.ok) throw new Error();
      if (j.chat) void sendDock(createClient(), studentId, [{ k: 'chat', m: j.chat }]);
      setState('done');
    } catch {
      setState('err');
    }
  }

  return (
    <section className="rounded-3xl border-2 border-gold bg-gradient-to-br from-gold-fill/60 to-ink-raised p-5 shadow-[0_10px_28px_-20px_rgba(107,70,214,.9)]">
      <div className="flex flex-wrap items-start gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gold-solid text-2xl text-white" aria-hidden="true">
          ➡️
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-gold">
            {t('Наступна рекомендована лекція')}
            {next.number != null ? ` · ${next.moduleTitle} · №${next.number}` : ` · ${next.moduleTitle}`}
          </p>
          <p className="mt-1 font-display text-xl leading-snug text-paper">
            {next.icon} {next.title}
          </p>
          {next.after && (
            <p className="mt-1 text-sm text-paper-muted">
              {t('Після теми «{title}»', { title: next.after.title })} ·{' '}
              <span className={ready ? 'text-correct' : 'text-gold'}>
                {ready ? t('зроблено {pct}% — можна йти далі', { pct }) : t('зроблено лише {pct}% — можна задати, але в поточній темі ще є незроблене', { pct })}
              </span>
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          {state === 'done' ? (
            <span className="rounded-xl bg-correct/10 px-4 py-2 text-sm font-semibold text-correct">
              {t('✓ Задано — учень отримав повідомлення')}
            </span>
          ) : (
            <button
              type="button"
              className="rounded-xl bg-gold-solid px-5 py-2.5 text-sm font-semibold text-white shadow hover:brightness-110 disabled:opacity-60"
              disabled={state === 'busy'}
              onClick={() => void assign()}
              data-testid="assign-next"
            >
              {state === 'busy' ? t('Задаю…') : t('Задати 1 кліком')}
            </button>
          )}
          {granted && state !== 'done' && <span className="text-xs text-paper-muted">{t('уже відкрита в курсі — клік надішле повідомлення в чат')}</span>}
          {state === 'err' && <span className="text-xs text-incorrect">{t('Не вдалося. Спробуй ще раз.')}</span>}
          <Link href={`/learn/${next.slug}`} prefetch={false} className="text-xs text-gold hover:underline">
            {t('Переглянути лекцію')}
          </Link>
        </div>
      </div>
    </section>
  );
}
