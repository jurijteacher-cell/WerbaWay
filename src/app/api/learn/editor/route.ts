import { NextResponse } from 'next/server';
import { slugify, serializeMeta } from '@/lib/editor/model';
import { SLUG_RE, baseOf, cleanFiles, preparePublish, snapshot } from '@/lib/editor/server';
import { starterBody } from '@/lib/editor/starter';
import { teacher } from '@/lib/editor/teacher';
import { pagePath, readRel, sha, syncContent, type Files } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

const KEEP_VERSIONS = 30;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const liveHash = (slug: string) => {
  const t = readRel(pagePath(slug));
  return t == null ? null : sha(t);
};

/** GET ?slug= — історія опублікованих версій */
export async function GET(req: Request) {
  const t = await teacher();
  if (!t) return bad('forbidden', 403);
  const slug = new URL(req.url).searchParams.get('slug') ?? '';
  const { data, error } = await t.supabase
    .from('lecture_versions')
    .select('id, title, created_at')
    .eq('slug', slug)
    .order('id', { ascending: false })
    .limit(KEEP_VERSIONS);
  return error ? bad(error.message, 500) : NextResponse.json({ versions: data });
}

/** PUT { slug, files, title, rev, baseHash } — автозбереження чернетки. 409 — її вже змінили в іншій вкладці. */
export async function PUT(req: Request) {
  const t = await teacher();
  if (!t) return bad('forbidden', 403);
  const b = (await req.json().catch(() => null)) as { slug?: string; files?: unknown; title?: string; rev?: number; baseHash?: string | null; force?: boolean } | null;
  const slug = b?.slug ?? '';
  if (!SLUG_RE.test(slug)) return bad('bad request');
  const files = cleanFiles(slug, b?.files);
  if (!files) return bad('bad files');
  const row = {
    title: String(b?.title ?? '').slice(0, 200),
    files,
    base_hash: b?.baseHash ?? null,
    updated_at: new Date().toISOString(),
    updated_by: t.user.id,
  };
  let rev = Number(b?.rev) || 0;
  // «Лишити мою» після конфлікту: пишемо поверх того, що є зараз
  if (b?.force) {
    const { data: cur } = await t.supabase.from('lecture_drafts').select('rev').eq('slug', slug).maybeSingle();
    rev = Number(cur?.rev) || 0;
  }
  if (rev > 0) {
    const { data, error } = await t.supabase.from('lecture_drafts').update({ ...row, rev: rev + 1 }).eq('slug', slug).eq('rev', rev).select('rev');
    if (error) return bad(error.message, 500);
    return data?.length ? NextResponse.json({ rev: rev + 1 }) : bad('conflict', 409);
  }
  const { error } = await t.supabase.from('lecture_drafts').insert({ slug, ...row, rev: 1 });
  if (error) return error.code === '23505' ? bad('conflict', 409) : bad(error.message, 500);
  return NextResponse.json({ rev: 1 });
}

type Body = {
  action?: 'create' | 'publish' | 'discard' | 'restore';
  slug?: string;
  files?: unknown;
  id?: number;
  title?: string;
  level?: string;
  module?: string;
  moduleTitle?: string;
  number?: number;
};

export async function POST(req: Request) {
  const t = await teacher();
  if (!t) return bad('forbidden', 403);
  await syncContent(true);
  const db = t.supabase;
  const b = (await req.json().catch(() => ({}))) as Body;

  if (b.action === 'create') {
    const title = (b.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!title) return bad('title');
    let module = b.module ?? '';
    const moduleTitle = (b.moduleTitle ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (module === 'new') {
      if (!moduleTitle) return bad('course');
      module = `custom-${Math.random().toString(36).slice(2, 8)}`;
    }
    if (module && !/^[a-z0-9][a-z0-9-]*$/.test(module)) return bad('course');
    const level = /^(A0|A1|A2|B1|B2)$/.test(b.level ?? '') ? b.level! : 'A1';
    let stem = `${module || 'pl'}-${slugify(title) || 'lekcja'}`.slice(0, 72);
    // «…-ru» сайт вважає російською копією лекції
    if (/-ru$/.test(stem)) stem += '-lekcja';
    let slug = stem;
    for (let n = 2; ; n++) {
      const { data } = await db.from('lecture_drafts').select('slug').eq('slug', slug).maybeSingle();
      if (!data && readRel(pagePath(slug)) == null) break;
      slug = `${stem}-${n}`;
    }
    const head = serializeMeta({ title, icon: '📘', level, number: String(Number(b.number) || 1), module, moduleTitle: module ? moduleTitle || module : '' });
    const files: Files = { [pagePath(slug)]: `${head}\n${starterBody()}` };
    const { error } = await db.from('lecture_drafts').insert({ slug, title, files, base_hash: null, rev: 1, updated_by: t.user.id });
    return error ? bad(error.message, 500) : NextResponse.json({ slug });
  }

  const slug = b.slug ?? '';
  if (!SLUG_RE.test(slug)) return bad('bad request');

  if (b.action === 'discard') {
    const { error } = await db.from('lecture_drafts').delete().eq('slug', slug);
    return error ? bad(error.message, 500) : NextResponse.json({ ok: true });
  }

  if (b.action === 'restore') {
    const { data: v } = await db.from('lecture_versions').select('title, files').eq('slug', slug).eq('id', Number(b.id)).maybeSingle();
    if (!v) return bad('not found', 404);
    const { data: cur } = await db.from('lecture_drafts').select('rev').eq('slug', slug).maybeSingle();
    const { error } = await db.from('lecture_drafts').upsert({
      slug,
      title: v.title,
      files: v.files,
      base_hash: liveHash(slug),
      rev: (cur?.rev ?? 0) + 1,
      updated_at: new Date().toISOString(),
      updated_by: t.user.id,
    });
    return error ? bad(error.message, 500) : NextResponse.json({ ok: true });
  }

  if (b.action === 'publish') {
    const draft = cleanFiles(slug, b.files);
    if (!draft) return bad('bad files');
    const { files, issues, title } = preparePublish(slug, draft);
    if (issues.length) return NextResponse.json({ error: 'issues', issues }, { status: 422 });

    if (Object.keys(files).length) {
      const now = new Date().toISOString();
      const { count } = await db.from('lecture_versions').select('id', { count: 'exact', head: true }).eq('slug', slug);
      const before = count ? null : snapshot(slug);
      const after = snapshot(slug, files);
      const versions = [before, after].filter(Boolean).map((f, i) => ({
        slug,
        title: f === before ? '' : title,
        files: f,
        created_by: t.user.id,
        created_at: new Date(Date.parse(now) + i).toISOString(),
      }));
      const { data: prev } = await db.from('lecture_published').select('files, base, merged_at').eq('slug', slug).maybeSingle();
      const keep = prev && !prev.merged_at ? prev : null;
      const { error } = await db.from('lecture_published').upsert({
        slug,
        files: { ...(keep?.files as Files | undefined), ...files },
        base: { ...baseOf(files), ...(keep?.base as Record<string, string> | undefined) },
        published_at: now,
        published_by: t.user.id,
        merged_at: null,
      });
      if (error) return bad(error.message, 500);
      const { error: ve } = await db.from('lecture_versions').insert(versions);
      if (ve) console.error('lecture_versions', ve.message);
      const { data: old } = await db.from('lecture_versions').select('id').eq('slug', slug).order('id', { ascending: false }).range(KEEP_VERSIONS, KEEP_VERSIONS + 50);
      if (old?.length) await db.from('lecture_versions').delete().in('id', old.map((x) => x.id));
    }
    // курс тепер записано в самій лекції
    await db.from('lecture_course').delete().eq('slug', slug);
    await db.from('lecture_drafts').delete().eq('slug', slug);
    await syncContent(true);
    return NextResponse.json({ ok: true, changed: Object.keys(files).length });
  }
  return bad('bad request');
}
