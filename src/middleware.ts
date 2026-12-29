import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_EXPLICIT_HEADER, LOCALE_HEADER, LOCALE_PARAM, LOCALE_SITE_HEADER, LOCALES } from '@/i18n/config';
import { VID_COOKIE, VID_MAX_AGE } from '@/lib/guest';

/**
 * Мова запиту: ?lang= (ембед у iframe куки не бачить) → кука → типова.
 * Кладемо її в заголовок, бо layout у Next не отримує searchParams, а мову
 * треба знати ще до рендера (<html lang>, словник інтерфейсу, глоси в лекції).
 */
function localeHeaders(request: NextRequest) {
  const param = request.nextUrl.searchParams.get(LOCALE_PARAM);
  const cookie = request.cookies.get(LOCALE_COOKIE)?.value;
  const chosen = [param, cookie].find((x) => x && (LOCALES as readonly string[]).includes(x));
  const locale = chosen ?? DEFAULT_LOCALE;
  const headers = new Headers(request.headers);
  headers.set(LOCALE_HEADER, locale);
  headers.set(LOCALE_EXPLICIT_HEADER, chosen ? '1' : '0');
  headers.set(LOCALE_SITE_HEADER, /^\/(embed|slides|api\/embed)(\/|$)/.test(request.nextUrl.pathname) ? '0' : '1');
  return headers;
}

const AUTH_COOKIE_RE = /^sb-.+-auth-token/;

/** Куки сесії Supabase (з усіма чанками .0, .1…), значення яких не розкодовується в UTF-8. */
function findBrokenAuthCookies(request: NextRequest): string[] {
  const groups = new Map<string, { name: string; idx: number; value: string }[]>();
  for (const c of request.cookies.getAll()) {
    if (!AUTH_COOKIE_RE.test(c.name)) continue;
    const m = c.name.match(/^(.*)\.(\d+)$/);
    const base = m ? m[1] : c.name;
    const list = groups.get(base) ?? [];
    list.push({ name: c.name, idx: m ? Number(m[2]) : -1, value: c.value });
    groups.set(base, list);
  }
  const broken: string[] = [];
  for (const list of groups.values()) {
    list.sort((a, b) => a.idx - b.idx);
    const whole = list.map((x) => x.value).join('');
    if (!whole.startsWith('base64-')) continue;
    try {
      const b64 = whole.slice(7).replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
      const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      broken.push(...list.map((x) => x.name));
    }
  }
  return broken;
}

const PROTECTED_PREFIXES = ['/lessons', '/teacher', '/dashboard', '/learn', '/words', '/writing', '/grammar'];

/** Public surfaces opened from Notion iframes — no auth, no Supabase round-trip. */
const PUBLIC_PREFIXES = ['/embed', '/slides', '/brand', '/api/embed', '/api/audio', '/api/unsplash'];

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const headers = localeHeaders(request);

  if (PUBLIC_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) {
    return NextResponse.next({ request: { headers } });
  }

  let response = NextResponse.next({ request: { headers } });

  // Next префетчить кожен видимий <Link>, а getUser() — це запит до Supabase Auth на кожен такий префетч.
  // Для залогіненого (є кука сесії) префетч не перевіряємо: справжній перехід піде повним запитом
  // через цей же middleware, а сторінки з приватними даними перевіряють користувача самі.
  const isPrefetch = request.headers.get('next-router-prefetch') === '1' || request.headers.get('purpose') === 'prefetch';
  if (isPrefetch && path !== '/' && request.cookies.getAll().some((c) => AUTH_COOKIE_RE.test(c.name))) {
    return response;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  // Preview deployments may have no Supabase env: don't crash every page, just treat as logged out.
  if (!supabaseUrl || !supabaseKey) {
    if (PROTECTED_PREFIXES.some((p) => path.startsWith(p)) && !/^\/lessons\/pl-/.test(path)) {
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      url.searchParams.set('next', path);
      return NextResponse.redirect(url);
    }
    return response;
  }

  // Битa кука сесії (обірвався інтернет посеред запису chunked-куки) валить @supabase/ssr
  // «Invalid UTF-8 sequence» не лише в getUser(), а й у фоновій ініціалізації клієнта — try/catch
  // це не ловить, і весь сайт віддає 500 MIDDLEWARE_INVOCATION_FAILED. Тому перевіряємо куки
  // ДО створення клієнта: биті стираємо і в браузері, і в запиті далі до сторінки → учень гість.
  const badAuthCookies = findBrokenAuthCookies(request);
  if (badAuthCookies.length) {
    console.error('[middleware] broken auth cookie, clearing:', badAuthCookies.join(', '));
    badAuthCookies.forEach((name) => request.cookies.delete(name));
    headers.set('cookie', request.cookies.toString());
    response = NextResponse.next({ request: { headers } });
  }
  const clearBadCookies = (res: NextResponse) => {
    badAuthCookies.forEach((name) => res.cookies.set({ name, value: '', path: '/', maxAge: 0 }));
    return res;
  };

  const supabase = createServerClient(
    supabaseUrl,
    supabaseKey,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({ name, value, ...options });
          response = NextResponse.next({ request: { headers } });
          response.cookies.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: '', ...options });
          response = NextResponse.next({ request: { headers } });
          response.cookies.set({ name, value: '', ...options });
        },
      },
    }
  );

  let user: Awaited<ReturnType<typeof supabase.auth.getUser>>['data']['user'] = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch (err) {
    // Supabase недоступний чи інший збій — сторінка відкривається як для гостя, а не 500
    console.error('[middleware] getUser failed:', err);
  }

  // Content-queue notebook lessons are public (LMS + Playwright)
  const isPublicQueueLesson = /^\/lessons\/pl-/.test(path);

  // Головна: одразу сюди, без зайвого заходу на сервер (page.tsx робив те саме ще одним запитом)
  // Гість бачить вхід прямо на «/» (rewrite): так Google індексує головну з її назвою й описом,
  // а не «перенаправлення на /login» з текстом форми у видачі.
  if (path === '/') {
    const url = request.nextUrl.clone();
    // учень — одразу на свій дашборд (Юра, 29.12.2026), викладач — на «Курс»
    let home = '/dashboard';
    if (user) {
      const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
      if (me?.role === 'teacher') home = '/learn';
    }
    url.pathname = user ? home : '/login';
    const next = user ? NextResponse.redirect(url) : NextResponse.rewrite(url, { request: { headers } });
    // оновлені куки сесії (refresh) мають дійти до браузера й тут
    response.cookies.getAll().forEach((c) => next.cookies.set(c));
    return clearBadCookies(next);
  }

  // Гість за публічним посиланням: стала «особистість» браузера на рік. Потрібна, щоб викладач
  // бачив його екран наживо (канал guest:<vid>), щоб зберігалися відповіді у вправах і щоб після
  // реєстрації переглянуті лекції переїхали на акаунт (claim_guest). Залогіненому — не треба.
  if (!user && /^\/s\/[A-Za-z0-9_-]{8,40}(\/|$)/.test(path) && !request.cookies.get(VID_COOKIE)?.value) {
    response.cookies.set({
      name: VID_COOKIE,
      value: crypto.randomUUID(),
      path: '/',
      maxAge: VID_MAX_AGE,
      sameSite: 'lax',
      httpOnly: false, // читає клієнт: назва каналу Realtime
      secure: process.env.NODE_ENV === 'production',
    });
  }

  const isProtected =
    !isPublicQueueLesson &&
    PROTECTED_PREFIXES.some((p) => path.startsWith(p));

  if (isProtected && !user) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', path);
    return clearBadCookies(NextResponse.redirect(url));
  }

  return clearBadCookies(response);
}

export const config = {
  // Файли з /public (обкладинки, аудіо, шрифти, слайди) не потребують ні сесії, ні мови:
  // без цього кожна картинка лекції чекала на запит до Supabase Auth.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpe?g|gif|webp|avif|svg|ico|mp3|m4a|ogg|wav|mp4|webm|woff2?|ttf|pdf|txt|xml|webmanifest|mjs|pfb)$).*)',
  ],
};
