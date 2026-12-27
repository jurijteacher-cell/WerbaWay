import { createHash } from 'crypto';
import { existsSync, readFileSync, readdirSync } from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

/**
 * Звідки сайт читає лекції й вправи: файли репо + правки з редактора лекцій (docs/LECTURE_EDITOR.md).
 *
 * Правка, опублікована в редакторі, лежить у Supabase (lecture_published) і перекриває файл репо
 * з тим самим шляхом, доки GitHub Action не перенесе її в репо. Читання лишається синхронним:
 * сторінка на вході робить `await syncContent()`, далі все бере з пам'яті.
 * Немає таблиці чи зв'язку з базою → сайт працює з файлів, як раніше.
 */

export type Files = Record<string, string>;

const cwd = process.cwd();
const relOf = (abs: string) => path.relative(cwd, abs).split(path.sep).join('/');

export const PAGE_DIR = 'src/content/pages';
export const EXERCISE_DIR = 'src/content/queue-published';
export const pagePath = (slug: string) => `${PAGE_DIR}/${slug}.md`;
/** Які файли може змінювати редактор */
export const EDITABLE_RE = /^src\/content\/(pages\/[a-z0-9][a-z0-9-]*\.md|queue-published\/[a-z0-9][a-z0-9-]*\.json)$/;

let published = new Map<string, string>();
let draft: Map<string, string> | null = null;
const listeners = new Set<() => void>();

const overlay = (rel: string) => draft?.get(rel) ?? published.get(rel);

/** Скинути кеш, коли опубліковано правку (кеші лекцій живуть, доки живе інстанс сервера) */
export function onContentChange(fn: () => void) {
  listeners.add(fn);
}

/** Кеш дозволено лише в продакшні й не для чернетки */
export const canCache = () => process.env.NODE_ENV === 'production' && !draft;

export function contentExists(abs: string): boolean {
  return overlay(relOf(abs)) !== undefined || existsSync(abs);
}

export function readContent(abs: string): string {
  return overlay(relOf(abs)) ?? readFileSync(abs, 'utf8');
}

/** Назви файлів теки разом із лекціями, яких у репо ще немає */
export function listContent(absDir: string): string[] {
  const names = new Set(existsSync(absDir) ? readdirSync(absDir) : []);
  const prefix = `${relOf(absDir)}/`;
  for (const m of [published, draft]) for (const k of m?.keys() ?? []) if (k.startsWith(prefix)) names.add(k.slice(prefix.length));
  return [...names].sort();
}

/** Те саме за шляхом від кореня репо; null — файлу немає */
export function readRel(rel: string): string | null {
  const abs = [cwd, rel].join('/');
  return contentExists(abs) ? readContent(abs) : null;
}

export const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/** sha256 файлу саме в репо (без правок редактора) */
export function repoHash(rel: string): string | null {
  const abs = [cwd, rel].join('/');
  return existsSync(abs) ? sha(readFileSync(abs, 'utf8')) : null;
}

/** Прочитати лекцію так, ніби чернетку вже опубліковано. fn — лише синхронна: перекриття діє, доки вона виконується. */
export function withDraft<T>(files: Files | null, fn: () => T): T {
  if (!files) return fn();
  const prev = draft;
  draft = new Map(Object.entries(files));
  try {
    return fn();
  } finally {
    draft = prev;
  }
}

/* ── синхронізація з базою ── */

const TTL = 2000;
let checkedAt = 0;
let signature = '';
let inflight: Promise<void> | null = null;

function client(key: string | undefined) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    // без кешу Next: інакше правка з'являлась би із запізненням; база не відповідає — не тримаємо сторінку
    global: { fetch: (i, init) => fetch(i, { ...init, cache: 'no-store', signal: AbortSignal.timeout(4000) }) },
  });
}

async function refresh() {
  const db = client(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!db) return;
  const { data: head, error } = await db.from('lecture_published').select('slug, published_at').is('merged_at', null).order('published_at');
  if (error) return;
  const sig = (head ?? []).map((r) => `${r.slug}@${r.published_at}`).join('|');
  if (sig === signature) return;
  const { data: rows, error: e2 } = await db.from('lecture_published').select('slug, files').is('merged_at', null).order('published_at');
  if (e2) return;
  const next = new Map<string, string>();
  const merged: string[] = [];
  for (const r of (rows ?? []) as { slug: string; files: Files }[]) {
    const files = Object.entries(r.files ?? {}).filter(([k]) => EDITABLE_RE.test(k));
    if (files.length && files.every(([k, v]) => repoHash(k) === sha(v))) merged.push(r.slug);
    for (const [k, v] of files) next.set(k, v);
  }
  published = next;
  signature = sig;
  for (const fn of listeners) fn();
  // деплой уже містить ці файли — далі знову головне репо
  if (merged.length && process.env.VERCEL_ENV === 'production') {
    const admin = client(process.env.SUPABASE_SERVICE_ROLE_KEY);
    await admin?.from('lecture_published').update({ merged_at: new Date().toISOString() }).in('slug', merged);
  }
}

/** Викликати на початку кожної сторінки й маршруту, що читають лекції. force — одразу після публікації. */
export async function syncContent(force = false): Promise<void> {
  if (!force && Date.now() - checkedAt < TTL) return;
  if (force) await inflight?.catch(() => undefined);
  inflight ??= refresh()
    .catch(() => undefined)
    .finally(() => {
      checkedAt = Date.now();
      inflight = null;
    });
  await inflight;
}
