import Link from 'next/link';
import type { StepRow, TimelineEntry } from '@/lib/lesson-timeline';
import { t } from '@/i18n/server';

/**
 * Хронологія тем учня (картка учня у викладача): теми в тому порядку, в якому ми їх проходили,
 * остання — підсвічена й розгорнута. Клік по темі розгортає, що в ній зроблено, а що ні:
 * кожна сторінка лекції й кожне вікно вправ домашки.
 */

const SOURCE: Record<TimelineEntry['source'], { label: string; cls: string }> = {
  class: { label: 'у класі', cls: 'bg-gold-fill/70 text-paper' },
  solo: { label: 'сам', cls: 'bg-ink-soft text-paper-muted' },
  share: { label: 'за посиланням', cls: 'bg-ink-soft text-paper-muted' },
};

function StatusDot({ s }: { s: StepRow['status'] }) {
  const cls =
    s === 'done'
      ? 'bg-correct text-white'
      : s === 'part'
        ? 'bg-gold-fill text-paper ring-1 ring-gold/50'
        : 'bg-ink text-paper-muted ring-1 ring-ink-line';
  return (
    <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${cls}`} aria-hidden="true">
      {s === 'done' ? '✓' : s === 'part' ? '◐' : ''}
    </span>
  );
}

function gradeCls(g: number | null) {
  return g == null ? 'text-paper-muted' : g >= 80 ? 'text-correct' : g >= 60 ? 'text-gold' : 'text-incorrect';
}

function Steps({ rows, fmt }: { rows: StepRow[]; fmt: (iso: string) => string }) {
  // кроки одного розділу — під його назвою
  const groups: { section: string; rows: StepRow[] }[] = [];
  for (const r of rows) {
    const g = groups[groups.length - 1];
    if (g && g.section === r.section) g.rows.push(r);
    else groups.push({ section: r.section, rows: [r] });
  }
  return (
    <ol className="flex flex-col gap-2">
      {groups.map((g, gi) => (
        <li key={`${g.section}-${gi}`}>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-paper-muted">{g.section}</p>
          <ul className="flex flex-col gap-1">
            {g.rows.map((r) => (
              <li
                key={r.key}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${r.status === 'none' ? 'bg-incorrect/5' : r.status === 'part' ? 'bg-gold-fill/25' : 'bg-correct/5'}`}
              >
                <StatusDot s={r.status} />
                <span className={`min-w-0 flex-1 truncate ${r.status === 'none' ? 'text-paper-muted' : 'text-paper'}`}>{r.label}</span>
                {r.total > 0 && (
                  <span className="shrink-0 font-mono text-xs text-paper-muted">
                    {r.done}/{r.total}
                  </span>
                )}
                {r.grade != null && <span className={`w-10 shrink-0 text-right text-xs font-semibold ${gradeCls(r.grade)}`}>{r.grade}%</span>}
                {r.status === 'none' ? (
                  <span className="shrink-0 text-xs text-incorrect">{t('не зроблено')}</span>
                ) : r.at ? (
                  <span className="hidden w-20 shrink-0 text-right text-xs text-paper-muted sm:inline">{fmt(r.at)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

export function LessonTimeline({
  entries,
  fmt,
  chat,
  answersBase,
}: {
  entries: TimelineEntry[];
  fmt: (iso: string) => string;
  chat: (slug: string) => { count: number; href: string } | null;
  /** /teacher/students/<id>/answers — збережені відповіді учня у вправах (лекція / домашка) */
  answersBase?: string;
}) {
  if (!entries.length) return <p className="text-paper-muted">{t('Ще жодної теми: учень не відкривав лекцій і не робив вправ.')}</p>;
  const last = entries[entries.length - 1];
  return (
    <div>
      <a
        href={`#topic-${last.slug}`}
        className="mb-5 flex items-center gap-3 rounded-2xl border-2 border-gold bg-gold-fill/40 px-4 py-3 shadow-[0_6px_18px_-14px_rgba(107,70,214,.8)] hover:bg-gold-fill/60"
      >
        <span className="text-2xl" aria-hidden="true">
          📍
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold uppercase tracking-wide text-gold">{t('Остання пройдена тема')}</span>
          <span className="block truncate font-display text-lg text-paper">
            {last.icon} {last.title}
          </span>
        </span>
        <span className="shrink-0 text-right text-sm text-paper-muted">
          {fmt(last.startedAt)}
          <span className="block text-xs">
            {t('зроблено {d} з {n}', { d: last.stepsDone, n: last.stepsTotal })}
          </span>
        </span>
      </a>

      <ol className="relative flex flex-col gap-3 before:absolute before:bottom-4 before:left-[15px] before:top-4 before:w-0.5 before:bg-ink-line before:content-['']">
        {entries.map((e, i) => {
          const isLast = e === last;
          const pct = e.stepsTotal ? Math.round((e.stepsDone / e.stepsTotal) * 100) : 0;
          const src = SOURCE[e.source];
          const c = chat(e.slug);
          const missing = [...e.steps, ...e.hwSteps].filter((s) => s.status !== 'done').length;
          return (
            <li key={e.slug} id={`topic-${e.slug}`} className="relative scroll-mt-24 pl-11">
              <span
                className={`absolute left-0 top-3 grid h-8 w-8 place-items-center rounded-full text-sm font-bold ${
                  isLast ? 'bg-gold-solid text-white ring-4 ring-gold-fill' : pct === 100 ? 'bg-correct text-white' : 'bg-ink-raised text-paper ring-2 ring-ink-line'
                }`}
              >
                {i + 1}
              </span>
              <details
                open={isLast}
                className={`group overflow-hidden rounded-2xl border bg-ink-raised shadow-[0_1px_0_#e6ebf8] ${isLast ? 'border-gold border-2' : 'border-ink-line'}`}
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-ink/40 [&::-webkit-details-marker]:hidden">
                  <span className="w-24 shrink-0 text-xs text-paper-muted">{fmt(e.startedAt)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      {e.level && <span className="rounded bg-gold-fill px-1.5 py-0.5 text-[11px] text-paper">{e.level}</span>}
                      <span className={`rounded-full px-2 py-0.5 text-[11px] ${src.cls}`}>{t(src.label)}</span>
                      {isLast && <span className="rounded-full bg-gold-solid px-2 py-0.5 text-[11px] font-semibold text-white">{t('остання')}</span>}
                      {e.homework?.assigned && (
                        <span className={`rounded-full px-2 py-0.5 text-[11px] ${e.homework.done ? 'bg-correct/10 text-correct' : 'bg-[#f4b7c5] text-paper'}`}>
                          {e.homework.done ? t('✓ домашку здано') : t('📝 домашка чекає')}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block font-display text-base leading-snug text-paper group-open:text-gold">
                      {e.icon} {e.title}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="h-2 w-20 overflow-hidden rounded-full bg-ink-line/70" title={t('зроблено {d} з {n}', { d: e.stepsDone, n: e.stepsTotal })}>
                      <span className={`block h-full rounded-full ${pct === 100 ? 'bg-correct' : 'bg-gold-solid'}`} style={{ width: `${pct}%` }} />
                    </span>
                    <span className="w-14 text-right font-mono text-xs text-paper">
                      {e.stepsDone}/{e.stepsTotal}
                    </span>
                    <span className="text-paper-muted transition-transform group-open:rotate-180" aria-hidden="true">
                      ▾
                    </span>
                  </span>
                </summary>
                <div className="border-t border-dashed border-ink-line px-4 py-4">
                  <p className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="text-paper-muted">
                      {missing ? t('Не зроблено: {n}', { n: missing }) : t('Усе зроблено ✓')}
                    </span>
                    <Link href={`/learn/${e.slug}`} prefetch={false} className="text-gold hover:underline">
                      {t('Відкрити лекцію')}
                    </Link>
                    {answersBase && (
                      <Link href={`${answersBase}/${e.slug}`} prefetch={false} className="text-gold hover:underline">
                        {t('👁 Відповіді в лекції')}
                      </Link>
                    )}
                    {answersBase && (e.homework?.assigned || e.hwSteps.length > 0) && (
                      <Link href={`${answersBase}/${e.slug}?hw=1`} prefetch={false} className="font-semibold text-gold hover:underline">
                        {t('👁 Відповіді в домашці')}
                      </Link>
                    )}
                    {c && (
                      <Link href={c.href} className="text-gold hover:underline">
                        {t('Чат цієї лекції ({n})', { n: c.count })}
                      </Link>
                    )}
                    <span className="text-xs text-paper-muted">
                      {t('востаннє {d}', { d: fmt(e.lastAt) })}
                    </span>
                  </p>
                  <div className="grid gap-6 md:grid-cols-2">
                    <div>
                      <p className="mb-2 font-display text-sm text-paper">{t('Лекція')}</p>
                      {e.steps.length ? <Steps rows={e.steps} fmt={fmt} /> : <p className="text-sm text-paper-muted">—</p>}
                    </div>
                    <div>
                      <p className="mb-2 font-display text-sm text-paper">{t('Домашка')}</p>
                      {e.hwSteps.length ? <Steps rows={e.hwSteps} fmt={fmt} /> : <p className="text-sm text-paper-muted">{t('Вправ у домашці немає.')}</p>}
                    </div>
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
