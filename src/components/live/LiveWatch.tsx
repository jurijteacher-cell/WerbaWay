'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import '@/components/lesson/lesson.css';
import Link from 'next/link';
import { useT } from '@/i18n/client';
import type { BookPage } from '@/lib/pages/pages';
import { LessonPager } from '@/components/lesson/LessonPager';
import { isLessonPath, lessonSlugOf, pickStudent, type ClassMsg, type Presence } from '@/lib/live/protocol';
import { useLiveChannel } from './useLiveChannel';
import { InfoSticker } from '@/components/ui/InfoSticker';

/**
 * Викладач бачить, що учень обирає й вписує у вправах; гортає лекцію сам.
 * Екран учня не передається: у викладача відкрита ВЛАСНА копія сторінки лекції, а вправи в ній
 * (iframe з ?ww_watch=1, див. LiveSpectator) показують стан, що приходить від учня.
 *
 *   учень (LiveBeacon) ──`st`: зміни стану вправ──▶ тут (storeRef) ──postMessage──▶ iframe вправи
 *   iframe вправи ──`ww-live-hello`──▶ тут: віддаємо збережений стан + просимо в учня свіжий (`need-st`)
 *
 * `topic` — classTopic(uid) для учня з акаунтом або guestTopic(vid) для гостя за посиланням;
 * `studentId` є лише в учня з акаунтом (кнопка «Пройдено, задати домашку»).
 */
export function LiveWatch({ topic, name, studentId }: { topic: string; name: string; studentId?: string }) {
  const t = useT();
  const [student, setStudent] = useState<Presence | null>(null);
  const [lesson, setLesson] = useState<{ path: string; title: string; pages: BookPage[] } | null>(null);
  /** сторінка, яку викладач відкрив сам; null — ще не гортав (тоді сторінка учня) */
  const [view, setView] = useState<number | null>(null);
  /** лічильник перемонтування вікон вправ: нова вкладка учня, «Оновити відповіді» */
  const [gen, setGen] = useState(0);
  /** зовнішнє гортання блокнота без перемонтування (смуга сторінок, «До учня», учень перейшов) */
  const [goto, setGoto] = useState<{ n: number; seq: number } | undefined>(undefined);
  const gotoSeq = useRef(0);
  const goPage = (n: number) => setGoto({ n, seq: ++gotoSeq.current });
  const viewRef = useRef<number | null>(null);
  viewRef.current = view;
  /** «Іти за учнем»: учень перегорнув сторінку — викладача переносить туди ж, навіть якщо він гортав сам */
  const [follow, setFollow] = useState(true);
  useEffect(() => {
    try {
      if (localStorage.getItem('ww_watch_follow') === '0') setFollow(false);
    } catch {
      /* ignore */
    }
  }, []);
  const followRef = useRef(follow);
  followRef.current = follow;
  const setFollowSaved = (v: boolean) => {
    setFollow(v);
    try {
      localStorage.setItem('ww_watch_follow', v ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (v) {
      setView(null);
      if (studentPgRef.current !== null) goPage(studentPgRef.current);
    }
  };
  const stageRef = useRef<HTMLDivElement>(null);
  const tabRef = useRef<string | undefined>(undefined);
  /** key вікна вправи → scope → стан, який прислав учень */
  const storeRef = useRef(new Map<string, Record<string, unknown>>());
  const sendRef = useRef<(m: ClassMsg) => Promise<boolean>>(() => Promise.resolve(false));

  /** усі вікна вправ на сцені з цим key (або всі) */
  const frames = (key?: string) =>
    Array.from(stageRef.current?.querySelectorAll<HTMLIFrameElement>('iframe[data-ww-live]') ?? []).filter(
      (f) => !key || f.dataset.wwLive === key
    );

  const push = (key: string, s: Record<string, unknown>, full?: boolean) => {
    for (const f of frames(key)) f.contentWindow?.postMessage({ type: 'ww-live-state', s, full }, window.location.origin);
  };

  /** попросити в учня повний стан вікна (або всіх вікон на сцені) */
  const askState = useCallback((key?: string) => {
    if (!tabRef.current) return;
    const keys = key ? [key] : [...new Set(frames().map((f) => f.dataset.wwLive ?? ''))].filter(Boolean);
    for (const k of keys) void sendRef.current({ k: 'need-st', key: k, to: tabRef.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // '-' — ще не вибрали вкладку: нові клієнти учня не шлють, доки не знаємо, яку дивитись
  const presence = (): Presence => ({ role: 'teacher', mode: 'watch', watch: tabRef.current ?? '-', at: Date.now() });
  const { link, send, track } = useLiveChannel({
    topic,
    presence,
    onMessage: (m) => {
      if (m.k !== 'st') return;
      const cur = m.full ? {} : { ...(storeRef.current.get(m.key) ?? {}) };
      for (const [scope, d] of Object.entries(m.s ?? {})) {
        if (d === null || d === undefined) delete cur[scope];
        else cur[scope] = d;
      }
      storeRef.current.set(m.key, cur);
      push(m.key, m.s ?? {}, m.full);
    },
    onPresence: (all) => {
      // «липка» вкладка: якщо в учня дві видимі вкладки з лекцією (телефон + ноутбук, два монітори),
      // pickStudent обирав найсвіжішу — і викладача перемикало туди-сюди з перезавантаженням усіх вправ.
      // Тепер лишаємось на поточній, поки вона жива, у лекції й перед очима.
      const keep = all.find((p) => p.role === 'student' && p.tab && p.tab === tabRef.current && p.mode === 'lesson' && p.vis !== false);
      const s = keep ?? pickStudent(all);
      setStudent(s);
      const tab = s?.mode === 'lesson' ? s.tab : undefined;
      if (tab !== tabRef.current) {
        tabRef.current = tab;
        storeRef.current.clear(); // стан іншої вкладки — чужий
        setGen((g) => g + 1);
        track(presence()); // скажемо учневі, яку вкладку дивимось — шле лише вона
      }
    },
  });
  sendRef.current = send;

  // вікно вправи (iframe) відкрилось: віддаємо те, що вже маємо, і просимо в учня свіже
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const d = e.data as { type?: string; key?: string } | null;
      if (!d || d.type !== 'ww-live-hello' || typeof d.key !== 'string') return;
      if (!frames(d.key).some((f) => f.contentWindow === e.source)) return;
      (e.source as Window).postMessage(
        { type: 'ww-live-state', s: storeRef.current.get(d.key) ?? {}, full: true },
        window.location.origin
      );
      askState(d.key);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askState]);

  // зв'язок відновився — за час обриву могли загубитись зміни
  const wasOnline = useRef(false);
  useEffect(() => {
    if (link === 'online' && wasOnline.current) askState();
    if (link === 'online') wasOnline.current = true;
  }, [link, askState]);

  const inLesson = !!student && student.mode === 'lesson' && isLessonPath(student.path);
  const lecturePath = inLesson ? (student?.path ?? '').replace(/\/+$/, '') : null;

  // сторінки лекції (чи домашки) учня — викладач гортає їх сам
  useEffect(() => {
    if (!lecturePath || lesson?.path === lecturePath) return;
    let off = false;
    // сторінки мовою учня: переклад може сховати блок (@hide) — номери сторінок мають збігатися з його
    fetch(`/api/teacher/live-lesson?path=${encodeURIComponent(lecturePath)}${student?.lang ? `&lang=${encodeURIComponent(student.lang)}` : ''}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { title?: string; pages?: BookPage[] } | null) => {
        if (off || !d?.pages?.length) return;
        setLesson({ path: lecturePath, title: d.title ?? '', pages: d.pages });
        setView(null);
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [lecturePath, lesson?.path]);

  const slug = inLesson ? lessonSlugOf(student?.path) : null;
  // сторінки чужої (попередньої) лекції не показуємо, поки вантажиться нова
  const pages = lesson && lesson.path === lecturePath ? lesson.pages : [];
  const studentPg = typeof student?.pg === 'number' && student.pg >= 0 && student.pg < pages.length ? student.pg : null;
  const cur = pages.length ? Math.min(view ?? studentPg ?? 0, pages.length - 1) : -1;
  const own = cur >= 0 ? pages[cur] : undefined;
  const following = view === null;
  const studentPgRef = useRef<number | null>(null);
  studentPgRef.current = studentPg;
  const jump = (n: number | null) => {
    setView(n);
    const to = n ?? studentPg;
    if (to !== null) goPage(to);
  };
  // учень перегорнув сторінку: з «Іти за учнем» викладача переносить туди ж (навіть якщо він гортав сам),
  // без нього — лише коли викладач і так дивиться екран учня
  const prevPg = useRef<number | null>(null);
  useEffect(() => {
    if (studentPg === null) return;
    const moved = prevPg.current !== null && prevPg.current !== studentPg;
    prevPg.current = studentPg;
    if (followRef.current && moved && viewRef.current !== null) {
      setView(null);
      goPage(studentPg);
    } else if (viewRef.current === null) goPage(studentPg);
  }, [studentPg]);
  const label = (p: BookPage) => (p.kind === 'text' || p.kind === 'goal' ? p.section : p.label);

  const status = link !== 'online'
    ? t('Підключаюсь…')
    : !student
      ? t("{name} зараз не на сайті. Щойно учень відкриє лекцію, тут з'являться його відповіді.", { name })
      : !inLesson
        ? t("{name} на сайті, але не в лекції. Відповіді з'являться, щойно учень відкриє лекцію.", { name })
        : !own
          ? t('Завантажую лекцію…')
          : null;

  const groups: { title: string; items: number[] }[] = [];
  pages.forEach((p, i) => {
    const title = p.num ? `${p.num}. ${p.section}` : p.section;
    const g = groups[groups.length - 1];
    if (g && g.title === title) g.items.push(i);
    else groups.push({ title, items: [i] });
  });

  useEffect(() => {
    // тримаємо поточну сторінку посередині смуги (лише по горизонталі — сторінку не крутимо)
    const chip = document.querySelector<HTMLElement>('.ww-watch-chip.is-cur');
    const strip = chip?.closest<HTMLElement>('.ww-watch-strip');
    if (chip && strip) {
      const d = chip.getBoundingClientRect().left - strip.getBoundingClientRect().left - strip.clientWidth / 2 + chip.offsetWidth / 2;
      strip.scrollBy({ left: d, behavior: 'smooth' });
    }
  }, [cur, pages.length]);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  const live = link === 'online' && inLesson;
  const stuPage = studentPg !== null ? pages[studentPg] : undefined;
  const away = studentPg !== null && cur >= 0 && cur !== studentPg;

  return (
    <div className="flex flex-col gap-3">
      <section className="ww-watch-bar" aria-label={t('Урок наживо')}>
        <div className="ww-watch-who">
          <span className={`ww-watch-ava${live ? ' is-live' : student ? ' is-site' : ''}`} aria-hidden="true">
            {initials || '?'}
            <i />
          </span>
          <div className="min-w-0">
            <p className="ww-watch-name">{name}</p>
            <p className="ww-watch-state">
              {link !== 'online'
                ? t('підключаюсь…')
                : inLesson
                  ? t('у лекції зараз')
                  : student
                    ? t('на сайті, не в лекції')
                    : t('не в мережі')}
            </p>
          </div>
        </div>
        <div className="ww-watch-lesson">
          {inLesson ? (
            <>
              <p className="ww-watch-title">{student?.title || slug || ''}</p>
              <p className="ww-watch-where">
                {stuPage && studentPg !== null ? (
                  <>
                    <span className="ww-watch-eye">👁</span> {t('учень на сторінці')} <b>{studentPg + 1}</b>/{pages.length} · {label(stuPage)}
                  </>
                ) : (
                  t('сторінка учня ще невідома')
                )}
              </p>
            </>
          ) : (
            <p className="ww-watch-where">{status}</p>
          )}
        </div>
        <div className="ww-watch-actions">
          <label className="ww-watch-follow" title={t('Учень перегорнув сторінку — тебе переносить туди ж')}>
            <input type="checkbox" checked={follow} onChange={(e) => setFollowSaved(e.target.checked)} />
            <span className="ww-watch-switch" aria-hidden="true" />
            {t('Іти за учнем')}
          </label>
          <button
            type="button"
            onClick={() => setGen((g) => g + 1)}
            disabled={!inLesson || link !== 'online'}
            className="ww-btn ww-btn-sm ww-btn-secondary"
            title={t('Якщо відповіді відстали від екрана учня')}
          >
            ⟳ {t('Оновити')}
          </button>
          {slug && studentId && (
            <Link href={`/learn/${slug}`} className="ww-btn ww-btn-sm ww-btn-secondary" target="_blank">
              {t('Лекція ↗')}
            </Link>
          )}
          <InfoSticker
            label={t('Підказка про гортання')}
            title={t('Як працює урок наживо')}
            items={[
              t('Учень гортає лекцію — з «Іти за учнем» тебе переносить на ту саму сторінку.'),
              t('Можеш гортати сам: учня це не чіпає. Кнопка «До учня» повертає на його сторінку.'),
              t('Відповіді у вправах приходять наживо. «Оновити» — якщо відстали.'),
            ]}
            place="down-end"
            tone="sky"
          />
        </div>
      </section>

      {pages.length > 0 && inLesson && (
        <nav className="ww-watch-pages" aria-label={t('Сторінки лекції')}>
          <button type="button" className="ww-watch-arrow" disabled={cur <= 0} onClick={() => jump(cur - 1)} aria-label={t('Попередня сторінка')}>
            ‹
          </button>
          <div className="ww-watch-strip">
            {groups.map((g) => (
              <div key={`${g.title}-${g.items[0]}`} className="ww-watch-group" title={g.title}>
                <span className="ww-watch-gtitle">{g.title}</span>
                <span className="ww-watch-chips">
                  {g.items.map((i) => (
                    <button
                      key={pages[i].key}
                      type="button"
                      className={`ww-watch-chip${i === cur ? ' is-cur' : ''}${i === studentPg ? ' is-stu' : ''}`}
                      onClick={() => jump(i)}
                      title={`${i + 1}. ${label(pages[i])}${i === studentPg ? ` — ${t('тут учень')}` : ''}`}
                      aria-current={i === cur ? 'page' : undefined}
                    >
                      {i + 1}
                    </button>
                  ))}
                </span>
              </div>
            ))}
          </div>
          <button type="button" className="ww-watch-arrow" disabled={cur >= pages.length - 1} onClick={() => jump(cur + 1)} aria-label={t('Наступна сторінка')}>
            ›
          </button>
        </nav>
      )}

      {away && inLesson && (
        <div className="ww-watch-away" role="status">
          {t('Ти на сторінці {a}, учень — на {b}.', { a: cur + 1, b: (studentPg ?? 0) + 1 })}
          <button type="button" className="ww-btn ww-btn-sm ww-btn-accent" onClick={() => jump(null)}>
            👁 {t('До учня')}
          </button>
        </div>
      )}

      <div className="ww-live-stage">
        {status && <p className="ww-live-status">{status}</p>}
        {own && inLesson && (
          <div ref={stageRef} className="ww-live-own" style={{ height: '78vh' }}>
            <div className="lp-root">
              <LessonPager
                key={`${gen}-${lecturePath}`}
                slug={slug ?? ''}
                pages={pages}
                initial={cur}
                hasHomework={false}
                doneHref={null}
                watch
                onPage={(i) => setView(i)}
                goto={goto}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
