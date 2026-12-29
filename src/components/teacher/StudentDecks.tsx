import { fmtDate } from '@/lib/analytics';
import { MY_DECK_SIZE, myDeckSlug, wordTr, type MyWord } from '@/lib/my-words';
import type { Word } from '@/lib/words';
import type { Locale } from '@/i18n/config';
import { t } from '@/i18n/server';

type Row = { id: string; term: string; tr: string; note?: string; known: boolean };

function Deck({ title, meta, rows, open }: { title: string; meta: string; rows: Row[]; open?: boolean }) {
  return (
    <details open={open} className="rounded-2xl border border-ink-line bg-ink-raised">
      <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">
        <span className="min-w-0 flex-1 font-semibold text-paper">{title}</span>
        <span className="text-sm text-paper-muted">{meta}</span>
      </summary>
      <ul className="divide-y divide-ink-line border-t border-ink-line">
        {rows.map((r) => (
          <li key={r.id} className="flex items-baseline gap-3 px-4 py-2 text-sm">
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <b className="text-paper">{r.term}</b> <span className="text-paper-muted">— {r.tr}</span>
            </span>
            {r.note && <span className="shrink-0 text-xs text-paper-muted">{r.note}</span>}
            {r.known && (
              <span className="shrink-0 font-bold text-correct" title={t('запам’ятав')} aria-label={t('запам’ятав')}>
                ✓
              </span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Колоди учня в його картці: власні слова (хто й коли додав) і колоди пройдених лекцій; ✓ — слово позначено вивченим. */
export function StudentDecks({
  studentId,
  locale,
  own,
  lessons,
  known,
}: {
  studentId: string;
  locale: Locale;
  own: MyWord[];
  lessons: { slug: string; title: string; words: Word[] }[];
  known: string[];
}) {
  const k = new Set(known);
  const mine = new Map<number, MyWord[]>();
  for (const w of own) mine.set(w.deck_no, [...(mine.get(w.deck_no) ?? []), w]);
  const done = (rows: Row[]) => rows.filter((r) => r.known).length;

  return (
    <div className="flex flex-col gap-3">
      {own.length === 0 && <p className="text-paper-muted">{t('Своїх слів у колодах ще немає.')}</p>}
      {[...mine].map(([n, list], i) => {
        const rows = list.map((w) => ({
          id: w.id,
          term: w.term,
          tr: wordTr(w, locale).t,
          note: `${w.created_by === studentId ? t('учень') : t('викладач')} · ${fmtDate(w.created_at)}`,
          known: k.has(`${myDeckSlug(n)}:${w.id}`),
        }));
        return <Deck key={n} title={t('Колода {n}', { n })} meta={`${rows.length}/${MY_DECK_SIZE} · ${t('вивчено {n}', { n: done(rows) })}`} rows={rows} open={i === 0} />;
      })}
      {lessons.length > 0 && (
        <details className="rounded-2xl border border-dashed border-ink-line">
          <summary className="cursor-pointer px-4 py-3 font-semibold text-paper">{t('Колоди з лекцій ({n})', { n: lessons.length })}</summary>
          <div className="flex flex-col gap-2 px-3 pb-3">
            {lessons.map((d) => {
              const rows = d.words.map((w) => ({ id: w.id, term: w.term, tr: w.tr, known: k.has(`${d.slug}:${w.id}`) }));
              return <Deck key={d.slug} title={d.title} meta={t('вивчено {n} з {m}', { n: done(rows), m: rows.length })} rows={rows} />;
            })}
          </div>
        </details>
      )}
    </div>
  );
}
