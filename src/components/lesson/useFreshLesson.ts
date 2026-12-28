import { useEffect, useRef } from 'react';

/** після гортання звіряємо версію не частіше, ніж раз на стільки */
const CHECK_MS = 60_000;

/**
 * Вкладка з лекцією може стояти відкритою днями, а лекцію тим часом змінили: в учня й викладача різні
 * сторінки. Звіряємо підпис (`sig`) з чинним, коли учень повернувся на вкладку й коли перегорнув сторінку;
 * відрізняється — перезавантажуємо на тій самій сторінці. Відповіді вправ і чернетки збережені.
 */
export function useFreshLesson(sig: string | undefined, pageKey: string | undefined, idx: number, exam: boolean) {
  const last = useRef(Date.now());
  const cur = useRef({ pageKey, idx });
  cur.current = { pageKey, idx };

  useEffect(() => {
    if (!sig) return;
    let off = false;
    const check = async () => {
      last.current = Date.now();
      try {
        const r = await fetch(`/api/learn/version?path=${encodeURIComponent(window.location.pathname)}`, { cache: 'no-store' });
        const now = r.ok ? ((await r.json()) as { sig?: string }).sig : undefined;
        if (off || !now || now === sig) return;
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
      if (Date.now() - last.current >= CHECK_MS) void check();
    };
    // іспит на час посеред частини не перериваємо — лише під час переходу між частинами
    const back = () => {
      if (!exam && document.visibilityState === 'visible') turned();
    };
    window.addEventListener('ww:lesson-page', turned);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('pageshow', back);
    window.addEventListener('focus', back);
    return () => {
      off = true;
      window.removeEventListener('ww:lesson-page', turned);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('pageshow', back);
      window.removeEventListener('focus', back);
    };
  }, [sig, exam]);
}
