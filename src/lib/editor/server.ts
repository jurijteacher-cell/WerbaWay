import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { applyCourseOverrides, fetchCourseOverrides, type CourseOverrides } from '@/lib/pages/course';
import { groupByCourse, listPages, parsePage, type PageMeta } from '@/lib/pages/pages';
import { EDITABLE_RE, EXERCISE_DIR, PAGE_DIR, listContent, pagePath, readRel, repoHash, sha, syncContent, withDraft, type Files } from '@/lib/pages/store';
import { fileProblems, finishBlock, finishFile, problems, stringifyLike } from './exercises';
import { BLOCK_KINDS, blockId, blocksOf, fileOf, parseEmbed, serializeMeta, splitFrontmatter, type Json, type Meta } from './model';

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,90}$/;
export const exPath = (file: string) => `${EXERCISE_DIR}/${file}`;

export type DraftRow = { slug: string; title: string; files: Files; base_hash: string | null; rev: number; updated_at: string };
export type CourseLesson = { slug: string; title: string; order: number };
export type CourseInfo = { code: string; title: string; level: string; lessons: CourseLesson[] };
export type EditorData = {
  slug: string;
  page: string;
  files: Record<string, Json>;
  /** файли, які чернетка вже змінила */
  changed: string[];
  baseHash: string | null;
  liveHash: string | null;
  rev: number;
  hasDraft: boolean;
  /** лекцію на сайті змінили вже після початку чернетки */
  stale: boolean;
  live: boolean;
  courses: CourseInfo[];
  /** урок вправ → інші лекції, які теж їх показують */
  shared: Record<string, string[]>;
};

/** Вправи, вставлені в сторінку: назви файлів */
export function exerciseFiles(page: string): string[] {
  const out = new Set<string>();
  for (const m of page.matchAll(/<embed\s+source="([^"]+)"/g)) {
    const e = parseEmbed(m[1]);
    if (e) out.add(fileOf(e.lesson, e.kind));
  }
  return [...out];
}

/** Лекція в редакторі показує курс, у який її перенесли кнопкою «Перенести» */
function withOverride(slug: string, raw: string, courses: CourseOverrides): string {
  const o = courses.get(slug);
  if (!o) return raw;
  const { meta, body } = splitFrontmatter(raw);
  const next: Meta = { ...meta, module: o.module, moduleTitle: o.module ? o.moduleTitle ?? o.module : '' };
  return serializeMeta(next) + body;
}

/** Курси з порядком лекцій (поле number у шапці файлу) */
export async function courseList(supabase: SupabaseClient): Promise<CourseInfo[]> {
  const order = new Map<string, number>();
  for (const f of listContent([process.cwd(), PAGE_DIR].join('/'))) {
    if (!f.endsWith('.md')) continue;
    const n = Number(splitFrontmatter(readRel(`${PAGE_DIR}/${f}`) ?? '').meta.number);
    if (Number.isFinite(n) && n) order.set(f.slice(0, -3), n);
  }
  const pages = applyCourseOverrides(listPages(), await fetchCourseOverrides(supabase)).filter((p) => !p.personal && p.module);
  return groupByCourse<PageMeta>(pages).map((g) => ({
    code: g.code,
    title: g.title,
    level: g.pages[g.pages.length - 1]?.level ?? 'A1',
    lessons: g.pages
      .map((p) => ({ slug: p.slug, title: p.title, order: order.get(p.slug) ?? 0 }))
      .sort((a, b) => a.order - b.order),
  }));
}

export async function openLesson(supabase: SupabaseClient, slug: string): Promise<EditorData | null> {
  await syncContent();
  const [{ data }, overrides, courses] = await Promise.all([
    supabase.from('lecture_drafts').select('slug, title, files, base_hash, rev, updated_at').eq('slug', slug).maybeSingle(),
    fetchCourseOverrides(supabase),
    courseList(supabase),
  ]);
  const draft = data as DraftRow | null;
  const live = readRel(pagePath(slug));
  if (!draft && live == null) return null;
  const page = draft?.files[pagePath(slug)] ?? withOverride(slug, live ?? '', overrides);

  const files: Record<string, Json> = {};
  const lessons = new Set<string>();
  const changed: string[] = [];
  const add = (name: string) => {
    if (files[name]) return;
    const text = draft?.files[exPath(name)] ?? readRel(exPath(name));
    if (text == null) return;
    try {
      files[name] = JSON.parse(text) as Json;
    } catch {
      /* зіпсований файл — вправа лишиться без редагування */
    }
  };
  exerciseFiles(page).forEach(add);
  for (const k of Object.keys(draft?.files ?? {})) {
    if (!k.startsWith(`${EXERCISE_DIR}/`)) continue;
    const name = k.slice(EXERCISE_DIR.length + 1);
    add(name);
    changed.push(name);
  }
  // файли самої лекції, навіть якщо їх зараз не вставлено: нова вправа має дописатися, а не стерти їх
  for (const kind of ['grammar', 'hw', 'vocab', 'comm-tasks', 'pictures']) add(fileOf(slug, kind));

  for (const m of page.matchAll(/<embed\s+source="([^"]+)"/g)) {
    const e = parseEmbed(m[1]);
    if (e) lessons.add(e.lesson);
  }
  const shared: Record<string, string[]> = {};
  for (const p of listPages()) {
    if (p.slug === slug) continue;
    const text = readRel(pagePath(p.slug)) ?? '';
    for (const l of lessons) if (text.includes(`/embed/${l}/`) || text.includes(`/slides/${l}`)) (shared[l] ??= []).push(p.title);
  }
  const liveHash = live == null ? null : sha(live);
  return {
    slug,
    page,
    files,
    changed,
    baseHash: draft ? draft.base_hash : liveHash,
    liveHash,
    rev: draft?.rev ?? 0,
    hasDraft: !!draft,
    stale: !!draft && draft.base_hash !== liveHash,
    live: live != null,
    courses,
    shared,
  };
}

/** Що прислав браузер: лише сторінка цієї лекції й файли вправ */
export function cleanFiles(slug: string, files: unknown): Files | null {
  if (!files || typeof files !== 'object') return null;
  const out: Files = {};
  for (const [k, v] of Object.entries(files as Record<string, unknown>)) {
    if (typeof v !== 'string' || !EDITABLE_RE.test(k)) return null;
    if (k.startsWith(`${PAGE_DIR}/`) && k !== pagePath(slug)) return null;
    if (k.endsWith('.json')) {
      try {
        const j = JSON.parse(v);
        if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
      } catch {
        return null;
      }
    }
    out[k] = v;
  }
  return out[pagePath(slug)] ? out : null;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const kindOf = (name: string) => name.replace(/\.json$/, '').match(/-(comm-tasks|grammar-board|vocab|pictures|grammar|hw|exam|slides)$/)?.[1] ?? '';

/**
 * Змінені вправи файлу — доведені до ладу (finishBlock), решта без змін. null — у файлі нічого не змінили.
 * ids — вправи, які стоять на сторінці (null — усі); issues — куди писати, чого у вправах бракує.
 */
function finishExercises(name: string, text: string, prevText: string | null, ids: Set<string> | null, issues: string[]): Json | null {
  const prev = prevText ? (JSON.parse(prevText) as Json) : undefined;
  const json = JSON.parse(text) as Json;
  if (same(prev, json)) return null;
  const kind = kindOf(name);
  if (!BLOCK_KINDS.includes(kind) || !blocksOf(json).length) {
    for (const p of fileProblems(kind, json)) issues.push(`«${json.title || name}»: ${p.text}`);
    return finishFile(kind, json);
  }
  const key = Array.isArray(json.blocks) ? 'blocks' : 'levels';
  const old = new Map(blocksOf(prev).map((b, i) => [blockId(b, i), b]));
  const list = blocksOf(json).flatMap((b, i) => {
    const id = blockId(b, i);
    if (same(old.get(id), b)) return [b];
    // нову вправу, яку одразу прибрали зі сторінки, у файл не пишемо
    if (ids && !ids.has(id)) return old.has(id) ? [old.get(id)!] : [];
    for (const p of problems(b)) issues.push(`«${b.title || 'Вправа без назви'}»: ${p.text}`);
    return [finishBlock(b)];
  });
  return { ...json, [key]: list };
}

/** Чернетка для перегляду: вправи вже такі, якими їх побачить учень (слова перемішано, банк складено) */
export function previewFiles(draft: Files): Files {
  const out: Files = { ...draft };
  for (const [path, text] of Object.entries(draft)) {
    if (!path.startsWith(`${EXERCISE_DIR}/`)) continue;
    try {
      const json = finishExercises(path.slice(EXERCISE_DIR.length + 1), text, readRel(path), null, []);
      if (json) out[path] = JSON.stringify(json);
    } catch {
      /* недописана вправа — показуємо як є */
    }
  }
  return out;
}

/**
 * Чернетка → файли для сайту: змінені вправи перевірено й приведено до ладу, незмінені файли не беремо.
 * issues — що треба виправити перед публікацією.
 */
export function preparePublish(slug: string, draft: Files): { files: Files; issues: string[]; title: string } {
  const issues: string[] = [];
  const page = draft[pagePath(slug)];
  const { meta, body } = splitFrontmatter(page);
  if (!meta.title?.trim()) issues.push('Лекція не має назви.');
  if (!body.trim()) issues.push('Лекція порожня.');
  const files: Files = {};
  if (readRel(pagePath(slug)) !== page) files[pagePath(slug)] = page;

  // лише вправи, що є на сторінці: видалена чи недописана не заважає
  const used = new Map<string, Set<string> | null>();
  for (const m of page.matchAll(/<embed\s+source="([^"]+)"/g)) {
    const e = parseEmbed(m[1]);
    if (!e) continue;
    const name = fileOf(e.lesson, e.kind);
    const ids = e.only ? [e.only] : e.ids;
    if (!ids || !BLOCK_KINDS.includes(e.kind)) used.set(name, null);
    else if (used.get(name) !== null) used.set(name, new Set([...(used.get(name) ?? []), ...ids]));
    if (!draft[exPath(name)] && readRel(exPath(name)) == null) issues.push(`Вправи «${name}» немає.`);
  }

  for (const [path, text] of Object.entries(draft)) {
    if (!path.startsWith(`${EXERCISE_DIR}/`)) continue;
    const name = path.slice(EXERCISE_DIR.length + 1);
    if (!used.has(name)) continue;
    const prevText = readRel(path);
    const json = finishExercises(name, text, prevText, used.get(name) ?? null, issues);
    if (json) files[path] = stringifyLike(prevText, json);
  }
  if (!issues.length) {
    try {
      withDraft({ ...draft, ...files }, () => parsePage(slug, page));
    } catch {
      issues.push('Сторінку не вдалося зібрати.');
    }
  }
  return { files, issues, title: meta.title ?? slug };
}

/** Повний знімок лекції (сторінка й усі її вправи) — для історії версій */
export function snapshot(slug: string, over: Files = {}): Files | null {
  return withDraft(over, () => {
    const page = readRel(pagePath(slug));
    if (page == null) return null;
    const out: Files = { [pagePath(slug)]: page };
    for (const n of exerciseFiles(page)) {
      const t = readRel(exPath(n));
      if (t != null && EDITABLE_RE.test(exPath(n))) out[exPath(n)] = t;
    }
    return out;
  });
}

export const baseOf = (files: Files) => Object.fromEntries(Object.keys(files).map((k) => [k, repoHash(k)]));
