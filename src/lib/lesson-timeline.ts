import { canCache, contentExists, onContentChange, readContent } from '@/lib/pages/store';
import path from 'path';
import type { AttemptRow } from '@/lib/analytics';
import { buildHomeworkPages, buildPages, donePages, loadPage, type BookPage, type PageBlock } from '@/lib/pages/pages';
import { windowBlockIds } from '@/lib/pages/exercise-blocks';

/**
 * Хронологія тем учня для картки викладача (Юра, 09.12.2026): які лекції ми проходили, у якому порядку,
 * і всередині кожної — які сторінки й блоки вправ зроблено, а які ні.
 * Джерела: lesson_progress (лекції в класі / за посиланням), page_progress (сторінки «Пройдено»),
 * embed_attempts (відповіді у вправах). Дата теми = найраніший слід учня в ній, тож хронологія
 * працює й для тих, з ким ми почали ще до появи сайту (лише вправи в Notion).
 */

const DIR = path.join(process.cwd(), 'src/content/queue-published');
type Block = { block_id?: string; title?: string; items?: { id?: string | number }[] };
const cache = new Map<string, Block[]>();
onContentChange(() => cache.clear());
function blocksOf(lessonId: string, embed: string): Block[] {
  const k = `${lessonId}-${embed}`;
  if (canCache() && cache.has(k)) return cache.get(k)!;
  const f = path.join(DIR, `${k}.json`);
  let out: Block[] = [];
  if (contentExists(f)) {
    try {
      const d = JSON.parse(readContent(f)) as { blocks?: Block[]; items?: Block['items'] };
      out = Array.isArray(d.blocks) ? d.blocks : d.items ? [{ block_id: '', items: d.items }] : [];
    } catch {
      out = [];
    }
  }
  cache.set(k, out);
  return out;
}

export type StepStatus = 'done' | 'part' | 'none';
export type StepRow = {
  key: string;
  section: string;
  label: string;
  kind: string;
  status: StepStatus;
  /** вправи: скільки завдань учень зробив / усього; для тексту — 0/0 */
  done: number;
  total: number;
  /** правильно з першої спроби, % (null — нічого не оцінено) */
  grade: number | null;
  at: string | null;
};

export type TimelineSource = 'class' | 'solo' | 'share';
export type TimelineEntry = {
  slug: string;
  title: string;
  level?: string;
  icon?: string;
  /** коли учень уперше щось зробив у цій темі */
  startedAt: string;
  /** коли востаннє */
  lastAt: string;
  source: TimelineSource;
  completedAt: string | null;
  homework: { assigned: boolean; done: boolean } | null;
  steps: StepRow[];
  hwSteps: StepRow[];
  /** підсумок: зроблено кроків / усього */
  stepsDone: number;
  stepsTotal: number;
};

type ProgressRow = { lesson_slug: string; completed_at: string; completed_via: string | null; homework_assigned_at: string | null; homework_done_at: string | null };
type PageRow = { lesson_slug: string; page_key: string; done_at: string };

const EMBED_RE = /\/embed\/([^/?#]+)\/([a-z-]+)/;

function embedStep(b: Extract<PageBlock, { k: 'embed' }>, base: Omit<StepRow, 'status' | 'done' | 'total' | 'grade' | 'at'>, mine: AttemptRow[], pageAt: string | null): StepRow {
  const m = EMBED_RE.exec(b.src);
  const lid = m?.[1] ?? '';
  const type = m?.[2] ?? b.kind;
  const ids = windowBlockIds(b.src);
  const blocks = blocksOf(lid, type).filter((x) => !ids || ids.includes(String(x.block_id ?? '')));
  const total = blocks.reduce((n, x) => n + (x.items?.length ?? 0), 0);
  const prefixes = blocks.map((x) => `${x.block_id}:`);
  const rows = mine.filter((r) => r.lesson_id === lid && r.embed === type && (!ids || prefixes.some((p) => r.item_id.startsWith(p))));
  const seen = new Set(rows.map((r) => r.item_id));
  const first = rows.filter((r) => r.attempt_no === 1 && r.is_correct != null);
  const done = total ? Math.min(seen.size, total) : seen.size;
  const at = rows.reduce<string | null>((x, r) => (!x || r.created_at > x ? r.created_at : x), pageAt);
  const tracked = total > 0 && ['grammar', 'hw', 'exam'].includes(type);
  const status: StepStatus = tracked
    ? done >= total
      ? 'done'
      : done > 0
        ? 'part'
        : pageAt
          ? 'part'
          : 'none'
    : pageAt || done
      ? 'done'
      : 'none';
  return {
    ...base,
    status,
    done: tracked ? done : 0,
    total: tracked ? total : 0,
    grade: first.length ? Math.round((first.filter((r) => r.is_correct).length / first.length) * 100) : null,
    at,
  };
}

function stepsFor(pages: BookPage[], mine: AttemptRow[], pageDone: Map<string, string>): StepRow[] {
  return pages.map((p) => {
    const base = { key: p.key, section: p.section, label: p.label, kind: p.kind };
    const pageAt = pageDone.get(p.key) ?? null;
    const emb = p.blocks.find((b): b is Extract<PageBlock, { k: 'embed' }> => b.k === 'embed');
    if (emb) return embedStep(emb, base, mine, pageAt);
    return { ...base, status: pageAt ? 'done' : 'none', done: 0, total: 0, grade: null, at: pageAt };
  });
}

export function buildTimeline(opts: {
  attempts: AttemptRow[];
  progress: ProgressRow[];
  pageRows: PageRow[];
  titles: Map<string, { title: string; level?: string; icon?: string }>;
}): TimelineEntry[] {
  const { attempts, progress, pageRows, titles } = opts;
  const slugs = new Set<string>([...progress.map((p) => p.lesson_slug), ...pageRows.map((p) => p.lesson_slug), ...attempts.map((a) => a.lesson_id)]);
  const out: TimelineEntry[] = [];
  for (const slug of slugs) {
    const meta = titles.get(slug);
    if (!meta) continue;
    const prog = progress.find((p) => p.lesson_slug === slug) ?? null;
    const mine = attempts.filter((a) => a.lesson_id === slug);
    const rowsHere = pageRows.filter((r) => r.lesson_slug === slug);
    const dates = [prog?.completed_at, ...mine.map((a) => a.created_at), ...rowsHere.map((r) => r.done_at)].filter((d): d is string => !!d).sort();
    if (!dates.length) continue;
    const page = loadPage(slug);
    const book = page ? buildPages(page) : [];
    const steps = stepsFor(book, mine, donePages(book, rowsHere));
    // домашка: рядок — кожна вправа; тексти (відео, письмо) прогресу не мають
    const hwSteps = page ? stepsFor(buildHomeworkPages(page).filter((p) => p.kind !== 'text'), mine, new Map()) : [];
    const all = [...steps, ...hwSteps];
    out.push({
      slug,
      title: meta.title,
      level: meta.level,
      icon: meta.icon,
      startedAt: dates[0],
      lastAt: dates[dates.length - 1],
      source: prog ? (prog.completed_via === 'share' ? 'share' : 'class') : 'solo',
      completedAt: prog?.completed_at ?? null,
      homework: prog && prog.completed_via !== 'share' ? { assigned: !!prog.homework_assigned_at, done: !!prog.homework_done_at } : null,
      steps,
      hwSteps,
      stepsDone: all.filter((s) => s.status === 'done').length,
      stepsTotal: all.length,
    });
  }
  // хронологія: у тому порядку, в якому ми їх починали
  out.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return out;
}

/** Остання пройдена тема — остання в хронології (найпізніше розпочата) */
export function lastTopic(entries: TimelineEntry[]): TimelineEntry | null {
  return entries.length ? entries[entries.length - 1] : null;
}

export type NextLesson = {
  slug: string;
  title: string;
  icon?: string;
  level?: string;
  number: number | null;
  moduleTitle: string;
  /** тема, після якої рекомендуємо */
  after: { slug: string; title: string; pct: number } | null;
};

/**
 * Наступна рекомендована лекція: у курсі останньої теми — перша лекція за найдальшою вже пройденою
 * (за порядком у карті курсу), якої учень ще не торкався. Якщо курс пройдено до кінця — null.
 */
export function nextLesson(
  entries: TimelineEntry[],
  modules: { code: string; title: string; lessons: { slug: string; title: string; number: number | null; level: string | null }[] }[],
  meta: Map<string, { icon?: string }>
): NextLesson | null {
  const last = entries[entries.length - 1];
  if (!last) return null;
  const mod = modules.find((m) => m.lessons.some((l) => l.slug === last.slug));
  if (!mod) return null;
  const touched = new Set(entries.map((e) => e.slug));
  const ordered = [...mod.lessons].sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9));
  const frontier = ordered.reduce((m, l, i) => (touched.has(l.slug) ? i : m), -1);
  const next = ordered.slice(frontier + 1).find((l) => !touched.has(l.slug));
  if (!next) return null;
  return {
    slug: next.slug,
    title: next.title,
    icon: meta.get(next.slug)?.icon,
    level: next.level ?? undefined,
    number: next.number,
    moduleTitle: mod.title,
    after: { slug: last.slug, title: last.title, pct: last.stepsTotal ? Math.round((last.stepsDone / last.stepsTotal) * 100) : 0 },
  };
}
