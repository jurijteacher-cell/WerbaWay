import { NextRequest, NextResponse } from 'next/server';
import { createUserClient } from '@/lib/supabase/user-token';

export const dynamic = 'force-dynamic';

/**
 * Стан вправ учня на сервері (таблиця embed_state, міграція 0030) — щоб вписане у вправах
 * не жило лише в localStorage одного браузера (lib/embed-server-state.ts).
 *
 * GET  ?key=<liveKey>  (Authorization: Bearer <token>)  → { rows: [{ scope, d, t }] } — свої рядки
 * GET  ?writing=1 → стан усіх диктантів учня (/embed/pl-pisanie-…/pisanie): «Moje błędy» збирає з них слова з помилками
 * POST { token, key, s: { scope: { t, d } | null } }     → { ok } — upsert / видалити (null = скинуто)
 * POST шле text/plain (keepalive з pagehide), тому токен у тілі. RLS: учень пише й читає лише своє,
 * акаунт викладача нічого не пише.
 */

const KEY_RE = /^\/embed\/[a-z0-9][a-z0-9-]*\/[a-z0-9-]+(\?[^#]*)?$/;
const MAX_SCOPES = 40;
const MAX_BYTES = 200_000;

function bearer(req: NextRequest) {
  const h = req.headers.get('authorization') ?? '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

export async function GET(req: NextRequest) {
  const token = bearer(req);
  const key = req.nextUrl.searchParams.get('key') ?? '';
  const writing = req.nextUrl.searchParams.get('writing') === '1';
  if (!token || (!writing && (!KEY_RE.test(key) || key.length > 400))) return NextResponse.json({ error: 'bad request' }, { status: 400 });
  const supabase = createUserClient(token);
  const { data: u } = await supabase.auth.getUser(token);
  if (!u?.user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const own = supabase.from('embed_state').select('scope, data, t').eq('student_id', u.user.id);
  const { data, error } = writing
    ? await own.like('embed_key', '/embed/pl-pisanie-%/pisanie%').order('t', { ascending: false }).limit(300)
    : await own.eq('embed_key', key).limit(MAX_SCOPES * 2);
  if (error) return NextResponse.json({ error: 'db' }, { status: 503 });
  return NextResponse.json(
    { rows: (data ?? []).map((r) => ({ scope: r.scope as string, d: r.data, t: Number(r.t) })) },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  let body: { token?: string; key?: string; s?: Record<string, { t?: number; d?: unknown } | null> };
  try {
    body = JSON.parse(await req.text());
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const { token, key, s } = body;
  if (!token || !key || !KEY_RE.test(key) || key.length > 400 || !s || typeof s !== 'object') {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }
  const entries = Object.entries(s).slice(0, MAX_SCOPES);
  const supabase = createUserClient(token);
  const { data: u } = await supabase.auth.getUser(token);
  if (!u?.user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const uid = u.user.id;

  const now = Date.now();
  const upserts: { student_id: string; embed_key: string; scope: string; data: unknown; t: number; updated_at: string }[] = [];
  const drops: string[] = [];
  for (const [scope, v] of entries) {
    if (!scope || scope.length > 200) continue;
    if (v === null) {
      drops.push(scope);
      continue;
    }
    if (!v || v.d === undefined) continue;
    const size = JSON.stringify(v.d).length;
    if (size > MAX_BYTES) continue;
    const t = typeof v.t === 'number' && Number.isFinite(v.t) ? Math.min(Math.round(v.t), now + 60_000) : now;
    upserts.push({ student_id: uid, embed_key: key, scope, data: v.d, t, updated_at: new Date().toISOString() });
  }
  if (upserts.length) {
    const { error } = await supabase.from('embed_state').upsert(upserts, { onConflict: 'student_id,embed_key,scope' });
    if (error) return NextResponse.json({ error: 'db' }, { status: 503 });
  }
  if (drops.length) {
    const { error } = await supabase.from('embed_state').delete().eq('student_id', uid).eq('embed_key', key).in('scope', drops);
    if (error) return NextResponse.json({ error: 'db' }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
