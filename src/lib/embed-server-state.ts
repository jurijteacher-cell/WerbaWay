'use client';

/**
 * Дзеркало стану вправ на сервері (таблиця embed_state, /api/embed/state).
 *
 * Раніше вписане у вправах жило лише в localStorage браузера учня: інший пристрій, інший браузер,
 * очищені дані — і домашка «пропадала», а викладач бачив відповіді лише наживо (Юра, 16.12.2026).
 *
 *   відкрив вправу → syncFromServer(): прочитати збережене на сервері, підставити в localStorage
 *                    те, що новіше за локальне; локальне новіше / якого нема на сервері — відправити
 *   змінив вправу  → embed-progress кличе слухача → пакет за 1,2 с (і на pagehide) → POST
 *
 * Пише лише учень з акаунтом (викладач і гість — ні). Поки стан сервера не прочитано, нічого
 * не відправляємо: інакше порожня вправа на новому пристрої затерла б збережені відповіді.
 */

import { getAccessToken, getState as authState, subscribe as authSubscribe } from '@/lib/embed-auth';
import { liveKey } from '@/lib/live/protocol';
import { isSpectator, readOwnEnvelopes, setProgressListener, writeEnvelope, type Envelope } from '@/lib/embed-progress';

const DEBOUNCE_MS = 1200;
/** у вікні вправи тримаємо лише вікна /embed/<lesson>/<embed> */
const EMBED_PATH = /^\/embed\/[a-z0-9][a-z0-9-]*\/[a-z0-9-]+$/;

let enabled = false;
let key = '';
let token: string | null = null;
/** scope → JSON останнього стану, який точно є на сервері (щоб не слати те саме) */
const known = new Map<string, string>();
const pending = new Map<string, Envelope<unknown> | null>();
let timer: ReturnType<typeof setTimeout> | null = null;
let started: Promise<void> | null = null;

function waitAuth(ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (authState().ready) return resolve();
    const tm = setTimeout(done, ms);
    const off = authSubscribe(() => {
      if (authState().ready) done();
    });
    function done() {
      clearTimeout(tm);
      off();
      resolve();
    }
  });
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flush(false), DEBOUNCE_MS);
}

async function flush(leaving: boolean) {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!enabled || !pending.size) return;
  if (!leaving) token = (await getAccessToken()) ?? token;
  if (!token) return;
  const batch: Record<string, Envelope<unknown> | null> = {};
  for (const [scope, env] of pending) {
    const j = env ? JSON.stringify(env.d) : null;
    if (j !== null && known.get(scope) === j) continue; // сервер уже має саме це
    if (j === null && !known.has(scope)) continue; // скидати нічого
    batch[scope] = env;
  }
  pending.clear();
  if (!Object.keys(batch).length) return;
  try {
    const r = await fetch('/api/embed/state', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ token, key, s: batch }),
    });
    if (!r.ok) throw new Error(String(r.status));
    for (const [scope, env] of Object.entries(batch)) {
      if (env) known.set(scope, JSON.stringify(env.d));
      else known.delete(scope);
    }
  } catch {
    // не вийшло — повернемо в чергу (новіші зміни, що прийшли за цей час, не перетираємо)
    for (const [scope, env] of Object.entries(batch)) if (!pending.has(scope)) pending.set(scope, env);
    if (!leaving) timer = setTimeout(() => void flush(false), 15_000);
  }
}

function onChange(scope: string, env: Envelope<unknown> | null) {
  if (!enabled) return;
  pending.set(scope, env);
  schedule();
}

/**
 * Один раз на вікно вправи, до того як вправи прочитають localStorage.
 * `deadline` — після нього результат уже не застосовуємо (вправи показано з локального стану).
 */
export function syncFromServer(deadline: number): Promise<void> {
  if (started) return started;
  started = (async () => {
    if (typeof window === 'undefined' || isSpectator()) return;
    if (!EMBED_PATH.test(window.location.pathname)) return;
    await waitAuth(Math.max(0, deadline - Date.now()));
    const a = authState();
    if (!a.userId || a.role === 'teacher') return;
    token = await getAccessToken();
    if (!token) return;
    key = liveKey(window.location.href);
    let rows: { scope: string; d: unknown; t: number }[] | null = null;
    try {
      const r = await fetch(`/api/embed/state?key=${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (r.ok) rows = ((await r.json()) as { rows?: typeof rows }).rows ?? [];
    } catch {
      rows = null;
    }
    // сервер недоступний або вже пізно — лишаємось на локальному стані, нічого не відправляємо
    if (!rows || Date.now() > deadline) return;

    const local = readOwnEnvelopes();
    const server = new Map(rows.map((r) => [r.scope, r]));
    for (const r of rows) {
      known.set(r.scope, JSON.stringify(r.d));
      const l = local[r.scope];
      if (!l || l.t < r.t) writeEnvelope(r.scope, { t: r.t, d: r.d });
    }
    enabled = true;
    setProgressListener(onChange);
    // локальне, якого немає на сервері або яке новіше, — відправляємо (так переїжджають і старі відповіді)
    for (const [scope, env] of Object.entries(local)) {
      const s = server.get(scope);
      if (!s || env.t > s.t) pending.set(scope, env);
    }
    if (pending.size) schedule();
    window.addEventListener('pagehide', () => void flush(true));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void flush(true);
    });
  })().catch(() => undefined);
  return started;
}
