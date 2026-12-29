import type { SupabaseClient } from '@supabase/supabase-js';
import { dayKey, fetchAttempts, summarize, type AttemptRow } from '@/lib/analytics';
import { allPoints, LEVELS, levelRank, type Level } from '@/lib/grammar-registry';
import { buildTimeline, nextLesson, type TimelineEntry } from '@/lib/lesson-timeline';
import { canSee, getAccess } from '@/lib/pages/access';
import { applyCourseOverrides } from '@/lib/pages/course';
import { groupByCourse, listPages } from '@/lib/pages/pages';
import { DAILY_MISTAKES, DAILY_WORDS, isDue, mistakeCard, type MistakeRow, type ReviewCard, type ReviewMistake, type ReviewRow, type ReviewWord } from '@/lib/review';
import type { LevelCount } from '@/lib/space-path';
import { loadPassedVocab } from '@/lib/vocab-passed';
import { loadMyDecks } from '@/lib/word-i18n';
import { isEnglishDeck, loadDeck, type Deck } from '@/lib/words';
import type { Locale } from '@/i18n/config';

/**
 * Усе, що показує дашборд учня (Юра, 29.12.2026). Рахуємо наживо зі слідів учня — окремої таблиці з підсумками немає,
 * тож цифри завжди сходяться з лекціями, словами й карткою учня у викладача.
 */

export type TopicState = 'done' | 'doing' | 'next';
export type LevelTopic = { point: string; pl: string; uk: string; state: TopicState };
export type HomeworkTodo = { slug: string; title: string; assignedAt: string; done: number; total: number };
export type LessonCard = { slug: string; title: string; at: string; done: number; total: number };

export type DashboardData = {
  level: Level | null;
  /** попередній рівень, з якого треба «прилетіти» (null — анімації переходу немає) */
  flightFrom: Level | null;
  /** рівень, який учень уже бачив (null — ще не заходив) */
  seenLevel: Level | null;
  /** рівень поставив викладач */
  levelManual: boolean;
  /** курс польської: теми граматики мають сенс; інакше показуємо лише уроки */
  polish: boolean;
  counts: LevelCount[];
  topics: Record<Level, LevelTopic[]>;
  lessonsDone: number;
  homework: HomeworkTodo[];
  words: { total: number; unknown: number; decks: string[] };
  review: { cards: ReviewCard[]; doneToday: number };
  week: { date: string; n: number }[];
  lessons: LessonCard[];
  lessonsTotal: number;
  next: { slug: string; title: string; kind: 'new' | 'continue' } | null;
};

type ProgressRow = { lesson_slug: string; completed_at: string; completed_via: string | null; homework_assigned_at: string | null; homework_done_at: string | null };
type PageRow = { lesson_slug: string; page_key: string; done_at: string };

const PAGE = 1000;
async function allPageRows(supabase: SupabaseClient, userId: string): Promise<PageRow[]> {
  const rows: PageRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data } = await supabase
      .from('page_progress')
      .select('lesson_slug, page_key, done_at')
      .eq('student_id', userId)
      .order('done_at')
      .order('lesson_slug')
      .order('page_key')
      .range(from, from + PAGE - 1);
    rows.push(...((data ?? []) as PageRow[]));
    if (!data || data.length < PAGE) return rows;
  }
}

/** PostgREST віддає не більш як 1000 рядків за раз */
async function allRows<T>(supabase: SupabaseClient, table: string, cols: string, userId: string, order: string[]): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from(table).select(cols).eq('student_id', userId);
    for (const o of order) q = q.order(o);
    const { data } = await q.range(from, from + PAGE - 1);
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return rows;
  }
}

const isPolish = (slug: string) => slug.startsWith('pl-');

/**
 * Рівень = рівень більшості з останніх шести лекцій; порівну — нижчий.
 * Засвоєні теми показують поступ усередині рівня, а не сам рівень: інакше той, хто почав одразу з B1, стояв би на A0.
 */
export function levelFromLessons(entries: Pick<TimelineEntry, 'slug' | 'level'>[]): Level | null {
  const own = entries.filter((e) => (LEVELS as readonly string[]).includes(e.level ?? '') && !e.slug.startsWith('pl-pisanie-'));
  const recent = own.slice(-6).map((e) => e.level as Level);
  if (!recent.length) return null;
  const n = new Map<Level, number>();
  for (const l of recent) n.set(l, (n.get(l) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || levelRank(a[0]) - levelRank(b[0]))[0][0];
}

export async function loadStudentDashboard(
  supabase: SupabaseClient,
  userId: string,
  opts: { locale: Locale; myDeckTitle: (n: number) => string; localeChosen: boolean; /** викладач дивиться дашборд учня */ byTeacher?: boolean }
): Promise<DashboardData> {
  const now = new Date();
  const embedIds = opts.byTeacher
    ? ((await supabase.from('embed_students').select('id').eq('user_id', userId)).data ?? []).map((r) => r.id as string)
    : null;
  const attemptsP: Promise<AttemptRow[]> = embedIds
    ? Promise.all(embedIds.map((id) => fetchAttempts(supabase, { studentId: id }))).then((x) => x.flat())
    : fetchAttempts(supabase);
  let mistakesQ = supabase
    .from('embed_attempts')
    .select('lesson_id, embed, item_id, prompt, answer, expected, created_at')
    .eq('is_correct', false)
    .eq('attempt_no', 1)
    .eq('item_type', 'fill-in-blank')
    .in('embed', ['grammar', 'hw'])
    .order('created_at', { ascending: false })
    .limit(300);
  if (embedIds) mistakesQ = mistakesQ.in('student_id', embedIds);

  const [attempts, { data: mistakes }, { data: progressRows }, pageRows, vocab, reviews, { data: lvl }, access, { data: grants }] = await Promise.all([
    attemptsP,
    mistakesQ,
    supabase.from('lesson_progress').select('lesson_slug, completed_at, completed_via, homework_assigned_at, homework_done_at').eq('student_id', userId),
    allPageRows(supabase, userId),
    allRows<{ lesson_slug: string; word_id: string; known: boolean }>(supabase, 'vocab_progress', 'lesson_slug, word_id, known', userId, ['lesson_slug', 'word_id']),
    allRows<ReviewRow>(supabase, 'review_items', 'key, box, due_at, reviewed_at', userId, ['key']),
    supabase.from('student_levels').select('level, seen_level').eq('student_id', userId).maybeSingle(),
    getAccess(supabase, userId),
    supabase.from('student_access').select('kind, ref, granted_at').eq('student_id', userId),
  ]);
  const progress = (progressRows ?? []) as ProgressRow[];

  const pages = applyCourseOverrides(listPages(opts.locale), access.courses).filter((p) => !access.trashed.has(p.slug));
  const bySlug = new Map(pages.map((p) => [p.slug, p]));
  const timeline = buildTimeline({
    attempts,
    progress,
    pageRows,
    titles: new Map(pages.map((p) => [p.slug, { title: p.title, level: p.level, icon: p.icon }])),
  });

  // ── рівень і теми
  const s = summarize(attempts, now);
  const state = new Map(s.topics.map((x) => [x.point, x.mastered ? 'done' : 'doing'] as const));
  const topics = Object.fromEntries(LEVELS.map((l) => [l, [] as LevelTopic[]])) as unknown as Record<Level, LevelTopic[]>;
  for (const p of allPoints()) topics[p.level].push({ point: p.point, pl: p.pl, uk: p.uk, state: state.get(p.point) ?? 'next' });
  const rank: Record<TopicState, number> = { doing: 0, done: 1, next: 2 };
  for (const l of LEVELS) topics[l].sort((a, b) => rank[a.state] - rank[b.state]);
  const counts: LevelCount[] = LEVELS.map((level) => ({
    level,
    total: topics[level].length,
    mastered: topics[level].filter((x) => x.state === 'done').length,
    started: topics[level].filter((x) => x.state === 'doing').length,
  }));

  const manual = (lvl?.level as Level | null) ?? null;
  const seen = (lvl?.seen_level as Level | null) ?? null;
  let level = manual ?? levelFromLessons(timeline);
  if (!manual && !level) {
    // ще нічого не робив: рівень відкритого йому курсу
    const open = pages.filter((p) => canSee(p, access) && (LEVELS as readonly string[]).includes(p.level ?? '')).map((p) => p.level as Level);
    level = open.sort((a, b) => levelRank(a) - levelRank(b))[0] ?? null;
  }
  // сам собою рівень не падає: одна повторювальна лекція нижчого рівня не відкидає назад
  if (!manual && level && seen && levelRank(seen) > levelRank(level)) level = seen;
  const flightFrom = level && seen && levelRank(level) > levelRank(seen) ? seen : null;

  // ── домашка
  const homework: HomeworkTodo[] = progress
    .filter((p) => p.homework_assigned_at && !p.homework_done_at && bySlug.has(p.lesson_slug))
    .map((p) => {
      const steps = timeline.find((e) => e.slug === p.lesson_slug)?.hwSteps ?? [];
      return { slug: p.lesson_slug, title: bySlug.get(p.lesson_slug)!.title, assignedAt: p.homework_assigned_at!, done: steps.filter((x) => x.status === 'done').length, total: steps.length };
    })
    .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));

  // ── слова: ті самі колоди, що в розділі «Слова»
  const passed = await loadPassedVocab(supabase, userId, attempts);
  const doneAt = new Map(progress.map((p) => [p.lesson_slug, p.completed_at]));
  const deckSlugs = [...new Set([...doneAt.keys(), ...passed.keys()])]
    .filter((x) => bySlug.has(x))
    .sort((a, b) => (doneAt.get(b) ?? passed.get(b) ?? '').localeCompare(doneAt.get(a) ?? passed.get(a) ?? ''));
  const keepSource = opts.locale === 'uk' && !opts.localeChosen && deckSlugs.length > 0 && deckSlugs.every(isEnglishDeck);
  const mine = await loadMyDecks(supabase, userId, opts.myDeckTitle, opts.locale);
  const decks: Deck[] = [
    ...mine.reverse(),
    ...deckSlugs.map((x) => loadDeck(x, bySlug.get(x)!.title, opts.locale, keepSource)).filter((d): d is Deck => !!d && d.words.length > 0),
  ];
  const known = new Set(vocab.filter((v) => v.known).map((v) => `${v.lesson_slug}:${v.word_id}`));
  const words = decks.flatMap((d) => d.words.map((w) => ({ w, deck: d.title })));
  const unknown = words.filter((x) => !known.has(x.w.key));

  // ── повторення на сьогодні
  const today = dayKey(now);
  const row = new Map(reviews.map((r) => [r.key, r]));
  const doneW = reviews.filter((r) => r.key.startsWith('w:') && dayKey(r.reviewed_at) === today).length;
  const doneM = reviews.filter((r) => r.key.startsWith('m:') && dayKey(r.reviewed_at) === today).length;
  const cardOf = (x: (typeof words)[number]): ReviewWord => ({ kind: 'word', key: `w:${x.w.key}`, term: x.w.term, tr: x.w.tr, ex: x.w.ex, from: x.deck });
  const wordPool = words.filter((x) => x.w.term && x.w.tr);
  const dueFirst = (a: { key: string }, b: { key: string }) => row.get(a.key)!.due_at.localeCompare(row.get(b.key)!.due_at);
  const dueWords = wordPool.map(cardOf).filter((c) => row.has(c.key) && isDue(row.get(c.key)!, now)).sort(dueFirst);
  const newWords = unknown.filter((x) => x.w.term && x.w.tr).map(cardOf).filter((c) => !row.has(c.key));
  const seenKeys = new Set<string>();
  const mistakeCards = ((mistakes ?? []) as MistakeRow[])
    .filter((r) => isPolish(r.lesson_id))
    .map((r): ReviewMistake | null => {
      const c = mistakeCard(r);
      if (!c || seenKeys.has(c.key)) return null;
      seenKeys.add(c.key);
      return { ...c, date: r.created_at };
    })
    .filter((c): c is ReviewMistake => !!c);
  const dueMistakes = mistakeCards.filter((c) => row.has(c.key) && isDue(row.get(c.key)!, now)).sort(dueFirst);
  // помилку сьогоднішнього заняття повертаємо не раніше завтрашнього дня
  const newMistakes = mistakeCards.filter((c) => !row.has(c.key) && dayKey(c.date) !== today);
  const cards: ReviewCard[] = [
    ...[...dueWords, ...newWords].slice(0, Math.max(0, DAILY_WORDS - doneW)),
    ...[...dueMistakes, ...newMistakes].slice(0, Math.max(0, DAILY_MISTAKES - doneM)),
  ];

  // ── уроки й куди йти далі
  const byLast = [...timeline].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  const touched = new Set(timeline.map((e) => e.slug));
  const freshGrant = ((grants ?? []) as { kind: string; ref: string; granted_at: string | null }[])
    .filter((g) => g.kind === 'lesson' && !touched.has(g.ref) && bySlug.has(g.ref))
    .sort((a, b) => (b.granted_at ?? '').localeCompare(a.granted_at ?? ''))[0];
  const last = byLast[0];
  let next: DashboardData['next'] = null;
  if (freshGrant && (!last || (freshGrant.granted_at ?? '') > last.lastAt)) next = { slug: freshGrant.ref, title: bySlug.get(freshGrant.ref)!.title, kind: 'new' };
  else if (last && last.steps.some((x) => x.status !== 'done') && canSee(bySlug.get(last.slug)!, access)) next = { slug: last.slug, title: last.title, kind: 'continue' };
  else {
    const mods = groupByCourse(pages).map((g) => ({ code: g.code, title: g.title, lessons: g.pages.map((p) => ({ slug: p.slug, title: p.title, number: p.number ?? null, level: p.level ?? null })) }));
    const n = nextLesson(timeline, mods, new Map());
    if (n && canSee(bySlug.get(n.slug)!, access)) next = { slug: n.slug, title: n.title, kind: 'new' };
    else if (freshGrant) next = { slug: freshGrant.ref, title: bySlug.get(freshGrant.ref)!.title, kind: 'new' };
  }

  const recent = timeline.slice(-6).map((e) => e.slug);
  const open = pages.filter((p) => canSee(p, access)).map((p) => p.slug);
  const sample = recent.length ? recent : open;
  return {
    level,
    flightFrom,
    seenLevel: seen,
    levelManual: !!manual,
    polish: !sample.length || sample.filter(isPolish).length * 2 >= sample.length,
    counts,
    topics,
    lessonsDone: timeline.length,
    homework,
    words: { total: words.length, unknown: unknown.length, decks: decks.filter((d) => d.words.some((w) => !known.has(w.key))).map((d) => d.slug).slice(0, 20) },
    review: { cards, doneToday: doneW + doneM },
    week: s.daily.slice(-7),
    lessons: byLast.slice(0, 4).map((e) => ({ slug: e.slug, title: e.title, at: e.lastAt, done: e.stepsDone, total: e.stepsTotal })),
    lessonsTotal: timeline.length,
    next,
  };
}
