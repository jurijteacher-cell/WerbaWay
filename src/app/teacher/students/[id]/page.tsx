import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireTeacher } from '@/app/teacher/results/requireTeacher';
import { fetchAttempts, fmtDate, summarize, type AttemptRow, type MockRow } from '@/lib/analytics';
import { groupByCourse, listPages, numberCourses } from '@/lib/pages/pages';
import { applyCourseOverrides, fetchCourseOverrides } from '@/lib/pages/course';
import { fetchHidden } from '@/lib/pages/trash';
import { loadDeck } from '@/lib/words';
import { loadPassedVocab } from '@/lib/vocab-passed';
import { avatarColor, initials, relDay } from '@/lib/students';
import { LessonTimeline } from '@/components/teacher/LessonTimeline';
import { buildTimeline, nextLesson } from '@/lib/lesson-timeline';
import { NextLessonCard } from '@/components/teacher/NextLessonCard';
import type { WritingCheck } from '@/lib/writing-check';
import { Activity, Section, TopicMastery, WeakList } from '@/components/dashboard/parts';
import { AccessEditor, type ModuleInfo } from '@/components/teacher/AccessEditor';
import { EmailStudent } from '@/components/teacher/EmailStudent';
import { LiveBadgeFor } from '@/components/live/LiveBadge';
import { getLocale, t } from '@/i18n/server';
import { StudentDecks } from '@/components/teacher/StudentDecks';
import type { MyWord } from '@/lib/my-words';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Tile({ value, label, tone }: { value: string | number; label: string; tone?: string }) {
  return (
    <div className="rounded-2xl border border-ink-line bg-ink-raised px-4 py-3 shadow-[0_1px_0_#e6ebf8]">
      <p className={`font-display text-3xl leading-none ${tone ?? 'text-paper'}`}>{value}</p>
      <p className="mt-1.5 text-sm text-paper-muted">{label}</p>
    </div>
  );
}

/** Профіль учня: прогрес, лекції, пройдені разом, слова, пробні іспити, доступ. id = акаунт або embed-учень (лише Notion). */
export default async function StudentProfilePage({ params, searchParams }: { params: { id: string }; searchParams: { dock?: string; lesson?: string } }) {
  await syncContent();
  const supabase = await requireTeacher(`/teacher/students/${params.id}`);
  if (!UUID.test(params.id)) notFound();

  const [{ data: profile }, { data: embedRows }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, role').eq('id', params.id).maybeSingle(),
    supabase.from('embed_student_stats').select('id, name, user_id').or(`id.eq.${params.id},user_id.eq.${params.id}`),
  ]);
  const userId = (profile?.id as string | undefined) ?? ((embedRows ?? []).find((e) => e.user_id)?.user_id as string | undefined) ?? null;
  const embeds = (embedRows ?? []).filter((e) => e.id === params.id || (userId && e.user_id === userId));
  if (!profile && !embeds.length) notFound();
  const name = (profile?.full_name as string) || (embeds[0]?.name as string) || t("Учень");

  const embedIds = embeds.map((e) => e.id as string);
  const attempts: AttemptRow[] = (
    await Promise.all(embedIds.map((id) => fetchAttempts(supabase, { studentId: id })))
  ).flat();

  const [{ data: progress }, { data: grants }, { data: vocab }, { data: mocks }, { data: pageRows }, { data: wchecks }, { data: ownWords }] = await Promise.all([
    userId
      ? supabase.from('lesson_progress').select('lesson_slug, completed_at, completed_via, homework_assigned_at, homework_done_at').eq('student_id', userId).order('completed_at', { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
    userId ? supabase.from('student_access').select('kind, ref').eq('student_id', userId) : Promise.resolve({ data: [] as never[] }),
    userId ? supabase.from('vocab_progress').select('lesson_slug, word_id, known').eq('student_id', userId) : Promise.resolve({ data: [] as never[] }),
    userId
      ? supabase.from('mock_results').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(10)
      : Promise.resolve({ data: [] as never[] }),
    userId
      ? supabase.from('page_progress').select('lesson_slug, page_key, done_at').eq('student_id', userId).limit(5000)
      : Promise.resolve({ data: [] as never[] }),
    userId
      ? supabase.from('writing_checks').select('id, lesson_id, answer, grade, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as never[] }),
    userId
      ? supabase.from('student_words').select('*').eq('student_id', userId).is('deleted_at', null).order('deck_no', { ascending: false }).order('created_at', { ascending: false }).limit(2000)
      : Promise.resolve({ data: [] as never[] }),
  ]);

  // скільки повідомлень чату прив'язано до кожної лекції (для посилання «Чат цієї лекції»)
  const chatCounts = new Map<string, number>();
  if (userId) {
    const { data: chatRows } = await supabase
      .from('class_messages')
      .select('lesson_slug')
      .eq('student_id', userId)
      .not('lesson_slug', 'is', null)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(2000);
    for (const r of chatRows ?? []) chatCounts.set(r.lesson_slug as string, (chatCounts.get(r.lesson_slug as string) ?? 0) + 1);
  }
  const chatLink = (slug: string) => {
    const n = chatCounts.get(slug) ?? 0;
    return n ? { count: n, href: `/teacher/students/${params.id}?dock=1&lesson=${encodeURIComponent(slug)}` } : null;
  };

  const s = summarize(attempts);
  const hidden = await fetchHidden(supabase);
  const pages = numberCourses(applyCourseOverrides(listPages(), await fetchCourseOverrides(supabase)).filter((p) => !hidden.has(p.slug)));
  const pageBySlug = new Map(pages.map((p) => [p.slug, p]));
  const done = progress ?? [];

  const timeline = buildTimeline({
    attempts,
    progress: done as never,
    pageRows: (pageRows ?? []) as never,
    titles: new Map(pages.map((p) => [p.slug, { title: p.title, level: p.level, icon: p.icon }])),
  });

  const vocabAt = userId ? await loadPassedVocab(supabase, userId, attempts) : new Map<string, string>();
  const decks = [...new Set([...done.map((r) => r.lesson_slug as string), ...vocabAt.keys()])]
    .filter((slug) => !hidden.has(slug))
    .map((slug) => loadDeck(slug)).filter((d): d is NonNullable<typeof d> => !!d && d.words.length > 0);
  const wordsTotal = decks.reduce((n, d) => n + d.words.length, 0);
  const wordsKnown = (vocab ?? []).filter((v) => v.known && decks.some((d) => d.slug === v.lesson_slug)).length;
  const hwTodo = done.filter((r) => r.homework_assigned_at && !r.homework_done_at).length;
  const hwDone = done.filter((r) => r.homework_done_at).length;
  const lastAt = [s.lastAt, done[0]?.completed_at as string | undefined].filter(Boolean).sort().pop() ?? null;

  // курси для перемикачів доступу: де більше лекцій — вище
  const modules: ModuleInfo[] = groupByCourse(pages).map((g) => ({
    code: g.code || 'other',
    title: g.title,
    lessons: g.pages.map((p) => ({ slug: p.slug, title: p.title, number: p.number ?? null, level: p.level ?? null })),
  }));
  const byModule = new Map(modules.map((m) => [m.code, m]));
  const courseTitles = (grants ?? [])
    .filter((g) => g.kind === 'module')
    .map((g) => byModule.get(g.ref as string)?.title ?? (g.ref as string));

  const next = nextLesson(timeline, modules, new Map(pages.map((p) => [p.slug, { icon: p.icon }])));
  const nextGranted = next
    ? (grants ?? []).some((g) => (g.kind === 'lesson' && g.ref === next.slug) || (g.kind === 'module' && byModule.get(g.ref as string)?.lessons.some((l) => l.slug === next.slug)))
    : false;
  const acc = s.accuracy;
  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <Link href="/teacher/students" className="text-sm text-paper-muted hover:text-gold">
        {t("← Учні")}
      </Link>

      {/* шапка профілю */}
      <header className="mt-4 flex flex-wrap items-center gap-5 rounded-3xl border border-ink-line bg-ink-raised p-5 shadow-[0_1px_0_#e6ebf8]">
        <span
          className="grid h-20 w-20 shrink-0 place-items-center rounded-full text-2xl font-bold text-paper shadow-sm"
          style={{ background: avatarColor(name) }}
          aria-hidden="true"
        >
          {initials(name)}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-3xl text-paper">{name}</h1>
          <p className="mt-1 text-sm text-paper-muted">
            {t("Остання активність:")} <b className="text-paper">{relDay(lastAt)}</b>
            {!userId && <span className="ml-2 rounded bg-ink-soft px-1.5 py-0.5">{t("лише Notion, без акаунта")}</span>}
          </p>
          {userId && (
            <div className="mt-2">
              <LiveBadgeFor studentId={userId} />
            </div>
          )}
          {courseTitles.length > 0 && (
            <p className="mt-2 flex flex-wrap gap-1.5">
              {courseTitles.map((t) => (
                <span key={t} className="rounded-full border border-ink-line bg-ink px-2.5 py-0.5 text-xs text-paper">
                  {t}
                </span>
              ))}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {userId && (
            <Link href={`/teacher/students/${userId}/dashboard`} className="ww-btn ww-btn-secondary">
              {t('Дашборд учня')}
            </Link>
          )}
          {userId && <EmailStudent studentId={userId} name={name} />}
          {userId && (
            <Link href={`/teacher/students/${userId}/watch`} className="ww-btn ww-btn-primary">
              {t("👁 Дивитися екран")}
            </Link>
          )}
          {embedIds[0] && (
            <Link href={`/teacher/results/${embedIds[0]}`} className="ww-btn ww-btn-secondary">
              {t("Усі відповіді у вправах")}
            </Link>
          )}
        </div>
      </header>

      {/* підсумки */}
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Tile value={userId ? done.length : '—'} label={t("лекцій разом")} />
        <Tile
          value={acc == null ? '—' : `${acc}%`}
          label={t("оцінка")}
          tone={acc == null ? undefined : acc >= 80 ? 'text-correct' : acc >= 60 ? 'text-gold' : 'text-incorrect'}
        />
        <Tile value={s.attempts} label={t("відповідей")} />
        <Tile value={s.activeDays} label={t("активних днів")} />
        <Tile value={userId ? `${wordsKnown}/${wordsTotal}` : '—'} label={t("слів запам’ятав")} />
        <Tile value={userId ? `${hwDone}/${hwDone + hwTodo}` : '—'} label={t("домашок здано")} tone={hwTodo ? 'text-gold' : undefined} />
      </div>

      <div className="mt-10 grid gap-8 [&>*]:min-w-0 lg:grid-cols-2">
        <Section title={t("Активність (28 днів)")}>
          <Activity daily={s.daily} />
        </Section>
        <Section title={t("Слабкі теми")}>
          {s.weak.length ? <WeakList weak={s.weak} /> : <p className="text-paper-muted">{t("Поки замало відповідей, щоб бачити слабкі теми.")}</p>}
        </Section>
        <Section title={t("Теми граматики")}>
          <TopicMastery topics={s.topics} mastered={s.mastered} />
        </Section>
      </div>

      {userId && next && (
        <div className="mt-6">
          <NextLessonCard studentId={userId} next={next} granted={nextGranted} />
        </div>
      )}

      {userId && (
        <div className="mt-10 scroll-mt-24" id="decks">
          <Section title={t('Колоди учня')}>
            <StudentDecks
              studentId={userId}
              locale={getLocale()}
              own={(ownWords ?? []) as MyWord[]}
              lessons={decks.map((d) => ({ slug: d.slug, title: pageBySlug.get(d.slug)?.title ?? d.title, words: (loadDeck(d.slug, undefined, getLocale()) ?? d).words }))}
              known={(vocab ?? []).filter((v) => v.known).map((v) => `${v.lesson_slug}:${v.word_id}`)}
            />
          </Section>
        </div>
      )}

      <div className="mt-10" id="topics">
        <Section title={t('Теми, які ми проходили ({n})', { n: timeline.length })}>
          <p className="mb-4 text-sm text-paper-muted">
            {t('У тому порядку, в якому учень їх починав. Клік по темі — що в ній зроблено, а що ні: кожна сторінка лекції й кожне вікно вправ домашки.')}
          </p>
          <LessonTimeline entries={timeline} fmt={fmtDate} chat={chatLink} answersBase={userId ? `/teacher/students/${userId}/answers` : undefined} />
        </Section>
      </div>

      {s.recentLessons.length > 0 && (
        <div className="mt-10">
          <Section title={t("Останні вправи")}>
            <ul className="divide-y divide-ink-line overflow-hidden rounded-2xl border border-ink-line bg-ink-raised">
              {s.recentLessons.slice(0, 8).map((l) => (
                <li key={l.lessonId} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate text-paper">{pageBySlug.get(l.lessonId)?.title ?? l.title}</span>
                  <span className="text-paper-muted">{l.attempts} відп.</span>
                  <span className={`w-12 text-right font-semibold ${l.pct == null ? 'text-paper-muted' : l.pct >= 80 ? 'text-correct' : l.pct >= 60 ? 'text-gold' : 'text-incorrect'}`}>
                    {l.pct == null ? '—' : `${l.pct}%`}
                  </span>
                  <span className="w-24 text-right text-paper-muted">{fmtDate(l.lastAt)}</span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}

      {(wchecks ?? []).length > 0 && (
        <div className="mt-10">
          <Section title={t('Письмо: AI-перевірки «як на іспиті» ({n})', { n: (wchecks ?? []).length })}>
            <ul className="flex flex-col gap-2">
              {((wchecks ?? []) as { id: string; lesson_id: string; answer: string; grade: WritingCheck; created_at: string }[]).map((w) => (
                <li key={w.id} className="rounded-xl border border-ink-line bg-ink-raised">
                  <details>
                    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-4 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
                      <span className="w-24 shrink-0 text-xs text-paper-muted">{fmtDate(w.created_at)}</span>
                      <span className="min-w-0 flex-1 truncate text-paper">{pageBySlug.get(w.lesson_id)?.title ?? w.lesson_id}</span>
                      <span className="text-xs text-paper-muted">{t('{n} слів', { n: w.grade.words })}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${w.grade.pass ? 'bg-correct/10 text-correct' : 'bg-incorrect/10 text-incorrect'}`}>
                        {w.grade.points}/{w.grade.max} · {w.grade.pct}%
                      </span>
                    </summary>
                    <div className="border-t border-dashed border-ink-line px-4 py-3 text-sm">
                      <p className="whitespace-pre-wrap text-paper">{w.answer}</p>
                      <p className="mt-2 text-paper-muted">
                        {w.grade.criteria.map((c) => `${c.name} ${c.points}/${c.max}`).join(' · ')}
                      </p>
                      {w.grade.comment && <p className="mt-2 text-paper">{w.grade.comment}</p>}
                      {w.grade.corrections.length > 0 && (
                        <ul className="mt-2 flex flex-col gap-1">
                          {w.grade.corrections.map((c, i) => (
                            <li key={i}>
                              <s className="text-incorrect">{c.wrong}</s> → <b className="text-correct">{c.right}</b>{' '}
                              <span className="text-paper-muted">{c.why}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}

      {(mocks ?? []).length > 0 && (
        <div className="mt-10">
          <Section title={t("Пробні іспити")}>
            <ul className="divide-y divide-ink-line overflow-hidden rounded-2xl border border-ink-line bg-ink-raised">
              {((mocks ?? []) as MockRow[]).map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate text-paper">{m.exam_label ?? m.lesson_id}</span>
                  <span className="font-semibold text-paper">
                    {m.total}/{m.max_total}
                  </span>
                  <span className={m.passed ? 'text-correct' : 'text-incorrect'}>{m.passed ? t("склав") : t("не склав")}</span>
                  <span className="w-24 text-right text-paper-muted">{fmtDate(m.created_at)}</span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}

      {userId && (
        <div className="mt-12" id="access">
          <Section title={t("Доступ до лекцій")}>
            <p className="mb-4 text-sm text-paper-muted">
              {t("Що учень бачить у «Курсі». Курс відкриває всі його лекції, зокрема майбутні. Лекції, позначені пройденими, відкриваються самі.")}
            </p>
            <AccessEditor
              studentId={userId}
              modules={modules}
              initial={(grants ?? []).map((g) => `${g.kind}:${g.ref}`)}
              done={done.map((d) => d.lesson_slug as string)}
            />
          </Section>
        </div>
      )}
    </main>
  );
}
