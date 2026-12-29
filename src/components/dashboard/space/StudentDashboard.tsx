import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getLocale, t } from '@/i18n/server';
import { localeChosen } from '@/i18n/explicit';
import { loadStudentDashboard, type HomeworkTodo } from '@/lib/student-dashboard';
import { HandIn } from './HandIn';
import { LevelTopics } from './LevelTopics';
import { ReviewDeck } from './ReviewDeck';
import { Scene } from './Scene';
import './space.css';

const TZ = 'Europe/Warsaw';
const HW_SHORT = 4;

function Bar({ value, total }: { value: number; total: number }) {
  const p = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="sd-bar" role="img" aria-label={`${p}%`}>
      <span style={{ width: `${p}%` }} />
    </div>
  );
}

/** Головна сторінка учня (Юра, 29.12.2026). byTeacher — той самий вигляд для викладача, без записів у базу. */
export async function StudentDashboard({ supabase, userId, byTeacher = false }: { supabase: SupabaseClient; userId: string; byTeacher?: boolean }) {
  const locale = getLocale();
  const d = await loadStudentDashboard(supabase, userId, {
    locale,
    localeChosen: localeChosen(),
    myDeckTitle: (n) => t('Мої слова · {n}', { n }),
    byTeacher,
  });
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: TZ }).format(now));
  const night = hour >= 18 || hour < 7;
  const level = d.level ?? 'A0';
  const date = (iso: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: TZ }).format(new Date(iso));
  const weekday = (day: string) => new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
  const weekTotal = d.week.reduce((n, x) => n + x.n, 0);
  const weekMax = Math.max(1, ...d.week.map((x) => x.n));
  const learn = `/words/play?decks=${d.words.decks.join(',')}&mode=cards&unknown=1`;

  const hwRow = (h: HomeworkTodo) => {
    const days = Math.floor((now.getTime() - new Date(h.assignedAt).getTime()) / 86400000);
    const ready = h.total > 0 && h.done === h.total;
    return (
      <li key={h.slug}>
        <div className="sd-hw-text">
          <Link href={`/learn/${h.slug}/hw`} className="sd-pl sd-hw-title">
            {h.title}
          </Link>
          <span className={days >= 7 ? 'sd-late' : 'sd-muted'}>
            {days >= 7 ? t('чекає {n} дн.', { n: days }) : t('задано {date}', { date: date(h.assignedAt) })}
            {h.total > 0 && <> · {ready ? t('усі вправи зроблено') : t('{done} з {total} вправ', { done: h.done, total: h.total })}</>}
          </span>
          {h.total > 0 && <Bar value={h.done} total={h.total} />}
        </div>
        {ready && !byTeacher ? (
          <HandIn slug={h.slug} />
        ) : (
          <Link href={`/learn/${h.slug}/hw`} className="sd-btn is-small">
            {h.done ? t('Доробити') : t('Зробити')}
          </Link>
        )}
      </li>
    );
  };

  return (
    <main className="sd-root">
      {(d.homework.length > 0 || d.words.unknown > 0) && (
        <div className="sd-alerts">
          {d.homework.length > 0 && (
            <div className="sd-alert is-hw" role="status">
              <span className="sd-alert-n">{d.homework.length}</span>
              <div>
                <strong>{t('Домашка ще не здана')}</strong>
                <span className="sd-alert-links">
                  {d.homework.slice(0, 3).map((h) => (
                    <Link key={h.slug} href={`/learn/${h.slug}/hw`} className="sd-pl">
                      {h.title}
                    </Link>
                  ))}
                  {d.homework.length > 3 && <a href="#homework">{t('ще {n}', { n: d.homework.length - 3 })}</a>}
                </span>
              </div>
            </div>
          )}
          {d.words.unknown > 0 && (
            <Link href={learn} className="sd-alert is-words">
              <span className="sd-alert-n">{d.words.unknown}</span>
              <div>
                <strong>{t('Ще не вивчені слова')}</strong>
                <span className="sd-alert-links">{t('Вчити зараз')}</span>
              </div>
            </Link>
          )}
        </div>
      )}

      <Scene
        counts={d.counts}
        level={level}
        flightFrom={byTeacher ? null : d.flightFrom}
        night={night}
        polish={d.polish}
        lessonsDone={d.lessonsDone}
        next={d.next}
        self={!byTeacher}
        remember={byTeacher || d.flightFrom || !d.level || d.level === d.seenLevel ? null : d.level}
      />

      <div className="sd-cols">
        <div className="sd-main">
          <ReviewDeck cards={d.review.cards} doneToday={d.review.doneToday} readOnly={byTeacher} />
          <section className="sd-card">
            <h2 className="sd-h2">{t('Відповіді за тиждень: {n}', { n: weekTotal })}</h2>
            <div className="sd-week">
              {d.week.map((x, i) => (
                <div key={x.date} title={String(x.n)}>
                  <span className="sd-week-col">
                    <i className={x.n ? undefined : 'is-zero'} style={{ height: `${x.n ? Math.max(8, Math.round((x.n / weekMax) * 100)) : 4}%`, animationDelay: `${i * 0.06}s` }} />
                  </span>
                  {weekday(x.date)}
                </div>
              ))}
            </div>
          </section>
        </div>
        <div className="sd-side">
          <section className="sd-card" id="homework">
            <h2 className="sd-h2">{t('Домашня робота')}</h2>
            {d.homework.length ? (
              <>
                <ul className="sd-hw">{d.homework.slice(0, HW_SHORT).map(hwRow)}</ul>
                {d.homework.length > HW_SHORT && (
                  <details className="sd-details">
                    <summary className="sd-more">{t('Показати ще {n}', { n: d.homework.length - HW_SHORT })}</summary>
                    <ul className="sd-hw">{d.homework.slice(HW_SHORT).map(hwRow)}</ul>
                  </details>
                )}
              </>
            ) : (
              <p className="sd-muted sd-gap">{t('Незроблених домашок немає.')}</p>
            )}
          </section>
          {d.words.total > 0 && (
            <section className="sd-card">
              <div className="sd-row">
                <h2 className="sd-h2">{t('Слова')}</h2>
                <Link href={d.words.unknown ? learn : '/words'} className="sd-btn is-small is-quiet">
                  {d.words.unknown ? t('Вчити') : t('До колод')}
                </Link>
              </div>
              <p className="sd-words">
                <strong>{d.words.total - d.words.unknown}</strong> {t('з {total} вивчено', { total: d.words.total })}
              </p>
              <Bar value={d.words.total - d.words.unknown} total={d.words.total} />
            </section>
          )}
        </div>
      </div>

      {d.lessons.length > 0 && (
        <section>
          <div className="sd-row sd-section-head">
            <h2 className="sd-h2">{t('Що ми пройшли')}</h2>
            <Link href={byTeacher ? `/teacher/students/${userId}#topics` : '/dashboard/details'} className="sd-more">
              {t('Усі уроки й статистика')}
            </Link>
          </div>
          <div className="sd-lessons">
            {d.lessons.map((l) => (
              <Link key={l.slug} href={`/learn/${l.slug}`} className="sd-card sd-lesson">
                <span className="sd-muted">{date(l.at)}</span>
                <span className="sd-pl sd-lesson-title">{l.title}</span>
                <span className="sd-muted">{l.done >= l.total ? t('Зроблено все') : t('{done} з {total} сторінок', { done: l.done, total: l.total })}</span>
                <Bar value={l.done} total={l.total} />
              </Link>
            ))}
          </div>
        </section>
      )}

      {d.polish && <LevelTopics topics={d.topics} level={level} />}
    </main>
  );
}
