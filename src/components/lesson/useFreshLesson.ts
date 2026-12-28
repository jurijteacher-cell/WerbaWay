import { useEffect, useRef } from 'react';

/** після гортання звіряємо версію не частіше, ніж раз на стільки */
const CHECK_MS = 60_000;
/** і просто поки вкладка перед очима: учень може довго сидіти на одній сторінці */
const POLL_MS = 180_000;

/** учень саме пише (поле на сторінці) або працює у вправі (iframe) — не смикаємо */
const busy = () => /^(IFRAME|INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');

/**
 * Учень ніколи не оновлює сторінку вручну (Юра, 28.12.2026).
 * Вкладка з лекцією може стояти відкритою днями, а лекцію тим часом змінили: в учня й викладача різні
 * сторінки. Звіряємо підпис (`sig`) з чинним, коли учень повернувся на вкладку, перегорнув сторінку й раз на 3 хв;
 * відрізняється — перезавантажуємо на тій самій сторінці. Відповіді вправ і чернетки збережені.
 */
export function useFreshLesson(sig: string | undefined, pageKey: string | undefined, idx: number, exam: boolean) {
  const last = useRef(Date.now());
  const cur = useRef({ pageKey, idx });
  cur.current = { pageKey, idx };

  useEffect(() => {
    if (!sig) return;
    let off = false;
    /** нова версія є, але учень саме пише — оновимо, щойно перегорне сторінку */
    let pending = false;
    const check = async (quiet = false) => {
      last.current = Date.now();
      try {
        const r = await fetch(`/api/learn/version?path=${encodeURIComponent(window.location.pathname)}`, { cache: 'no-store' });
        const now = r.ok ? ((await r.json()) as { sig?: string }).sig : undefined;
        if (off || !now || now === sig) return;
        if (quiet && (exam || busy())) {
          pending = true;
          return;
        }
        // на ту саму версію двічі не перезавантажуємось
        if (sessionStorage.getItem('ww_fresh_sig') === now) return;
        sessionStorage.setItem('ww_fresh_sig', now);
        const url = new URL(window.location.href);
        url.searchParams.delete('ex');
        url.searchParams.set('p', String(cur.current.idx + 1));
        if (cur.current.pageKey) url.searchParams.set('at', cur.current.pageKey);
        window.location.replace(url);
      } catch {
        /* немає мережі — звіримо наступного разу */
      }
    };
    const turned = () => {
      if (pending || Date.now() - last.current >= CHECK_MS) void check();
    };
    // іспит на час посеред частини не перериваємо — лише під час переходу між частинами
    const back = () => {
      if (!exam && document.visibilityState === 'visible') turned();
    };
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') void check(true);
    }, POLL_MS);
    window.addEventListener('ww:lesson-page', turned);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('pageshow', back);
    window.addEventListener('focus', back);
    return () => {
      off = true;
      clearInterval(poll);
      window.removeEventListener('ww:lesson-page', turned);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('pageshow', back);
      window.removeEventListener('focus', back);
    };
  }, [sig, exam]);
}
