import Link from 'next/link';
import { PencilLine } from 'lucide-react';
import { buildHomeworkPages, buildPages, type BookPage, type ParsedPage } from '@/lib/pages/pages';
import { bookSig, pageIndexFrom, type PageQuery } from '@/lib/pages/book-ref';
import { HomeworkDone } from './HomeworkDone';
import { LessonPager } from './LessonPager';
import { ShareButton } from './ShareButton';
import { TrashButton, TrashRowActions } from './TrashButton';
import './lesson.css';
import { t } from '@/i18n/server';

type Props = {
  page: ParsedPage;
  mode: 'lecture' | 'homework';
  /** яку сторінку відкрити: параметри адреси ?at= / ?p= */
  query?: PageQuery;
  /** показати викладачеві посилання на його нотатки */
  teacherNotes?: boolean;
  /** homework mode: стан із lesson_progress */
  hw?: { assigned: boolean; done: boolean } | null;
  /** публічне посилання: адреса лекції /s/<токен>, без меню сайту */
  publicBase?: string;
  /** викладач: кнопки «Поділитися» і «У кошик» */
  canShare?: boolean;
  /** перегляд чернетки в редакторі: сторінки вже зібрано з неї */
  book?: BookPage[];
  /** перегляд чернетки: домашка перемикається в банері, а не за адресою /hw */
  hideHomeworkLink?: boolean;
  /** викладач переглядає лекцію з кошика */
  inTrash?: boolean;
  /** учень з акаунтом: сторінки, які він уже позначив «Пройдено» (null — прогрес не ведеться) */
  progressDone?: string[] | null;
  /** застаріле: поле відповіді з AI-перевіркою тепер під кожним письмовим завданням завжди (Юра, 15.12) */
  writing?: boolean;
};

export function LessonView({ page, mode, hw, query, teacherNotes, publicBase, canShare, inTrash, progressDone, book: ready, hideHomeworkLink }: Props) {
  const base = publicBase ?? `/learn/${page.meta.slug}`;
  const { meta } = page;
  const book = ready ?? (mode === 'homework' ? buildHomeworkPages(page) : buildPages(page));
  const pageIndex = pageIndexFrom(book, query);
  // перегляд чернетки (ready) із чинною лекцією не звіряємо
  const sig = ready ? undefined : bookSig(book);
  const exercises = book.filter((p) => p.kind !== 'text' && p.kind !== 'goal').length;

  return (
    <main className="lp-root">
      <LessonHero meta={meta}>
        {inTrash && (
          <div className="mb-4 rounded-xl border border-[#f4b7c5] bg-[#fff4f6] px-4 py-3">
            <p className="mb-2 text-sm text-paper">
              {t("🗑 Ця лекція в кошику — учні її не бачать.")} <Link href="/teacher/trash">{t("Кошик")}</Link>
            </p>
            <TrashRowActions slug={meta.slug} title={meta.title} after="/teacher/trash" />
          </div>
        )}
        {canShare && (
          <div className="mb-4 flex flex-wrap gap-2">
            {mode === 'lecture' && !publicBase && (
              <Link href={`/teacher/editor/${meta.slug}`} prefetch={false} className="ww-btn ww-btn-accent ww-btn-sm">
                <PencilLine size={15} aria-hidden /> {t('Редагувати')}
              </Link>
            )}
            <ShareButton slug={meta.slug} title={meta.title} />
            {mode === 'lecture' && !publicBase && <TrashButton slug={meta.slug} title={meta.title} after="/learn" />}
          </div>
        )}
        <dl className="lp-props">
          {mode === 'homework' && (
            <div>
              <dt>{t("Сторінка")}</dt>
              <dd>
                <span className="lp-chip lp-badge-hw">{t("Домашнє завдання")}</span>
              </dd>
            </div>
          )}
          {meta.level && (
            <div>
              <dt>{t("Рівень")}</dt>
              <dd>
                <span className="lp-chip lp-chip-level">{meta.level}</span>
              </dd>
            </div>
          )}
          {meta.moduleTitle && (
            <div>
              <dt>{t("Курс")}</dt>
              <dd>
                {meta.moduleTitle}
                {meta.number != null && <span className="lp-muted">, урок {meta.number}</span>}
              </dd>
            </div>
          )}
          {exercises > 0 && (
            <div>
              <dt>{t("Вправи")}</dt>
              <dd>{exercises}</dd>
            </div>
          )}
          {teacherNotes && (
            <div>
              <dt>{t("Викладачеві")}</dt>
              <dd>
                <Link href={`/teacher/lesson/${meta.slug}`}>{t("Нотатки до уроку")}</Link>
              </dd>
            </div>
          )}
          {page.hasHomework && !hideHomeworkLink && (
            <div>
              <dt>{mode === 'homework' ? t("Лекція") : t("Домашка")}</dt>
              <dd>
                {mode === 'homework' ? (
                  <Link href={base}>{t("Повернутися до лекції")}</Link>
                ) : (
                  <Link href={`${base}/hw`}>{t("Відкрити домашнє завдання")}</Link>
                )}
              </dd>
            </div>
          )}
        </dl>
      </LessonHero>

      {mode === 'lecture' && (
        <LessonPager
          writing
          words={!publicBase && !ready}
          slug={meta.slug}
          pages={book}
          initial={pageIndex}
          sig={sig}
          hasHomework={page.hasHomework && !hideHomeworkLink}
          base={base}
          doneHref={publicBase ? null : '/learn'}
          progress={progressDone ? { done: progressDone } : undefined}
        />
      )}

      {mode === 'homework' && (
        <>
          <LessonPager
            writing
            words={!publicBase && !ready}
            slug={meta.slug}
            pages={book}
            initial={pageIndex}
            sig={sig}
            hasHomework={false}
            base={base}
            doneHref={publicBase ? null : '/learn'}
          />
          {hw && <HomeworkDone slug={meta.slug} assigned={hw.assigned} done={hw.done} />}
        </>
      )}
    </main>
  );
}

/** Шапка сторінки як у Notion: обкладинка на всю ширину, іконка-наліпка, заголовок, властивості */
function LessonHero({ meta, children }: { meta: ParsedPage['meta']; children: React.ReactNode }) {
  return (
    <header className="lp-hero">
      <div className="lp-cover-wrap">
        {meta.cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={meta.cover} alt="" className="lp-cover" />
        ) : (
          <div className="lp-cover lp-cover-empty" />
        )}
        <div className="lp-stripe" aria-hidden="true" />
      </div>
      <div className="lp-hero-body">
        <div className="lp-icon" aria-hidden="true">
          {meta.icon ?? '📘'}
        </div>
        <h1>{meta.title}</h1>
        {children}
      </div>
    </header>
  );
}
