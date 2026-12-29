'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import '@/components/lesson/lesson.css';
import Link from 'next/link';
import { useT } from '@/i18n/client';
import type { BookPage } from '@/lib/pages/pages';
import { LessonPager } from '@/components/lesson/LessonPager';
import { isLessonPath, lessonSlugOf, pickStudent, type ClassMsg, type Presence } from '@/lib/live/protocol';
import { useLiveChannel } from './useLiveChannel';
import { WA_HELLO_EVENT, WA_LIVE, WA_STATE_EVENT } from '@/lib/written-live';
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
/** поточна вкладка учня схована довше — тоді переходимо на іншу, видиму */
const TAB_HIDDEN_MS = 10_000;
/** сторінка учня має простояти стільки, перш ніж «Іти за учнем» перенесе викладача */
const FOLLOW_SETTLE_MS = 1_200;
/** поточна вкладка учня зникла з присутності — стільки чекаємо, поки вона повернеться, нічого не чіпаючи */
const LOST_GRACE_MS = 20_000;

/** `card` — куди веде ім'я учня (його картка) */
export function LiveWatch({ topic, name, studentId, card }: { topic: string; name: string; studentId?: string; card: string }) {
  const t = useT();
  const [student, setStudent] = useState<Presence | null>(null);
  const [lesson, setLesson] = useState<{ path: string; slug?: string; title: string; sig?: string; pages: BookPage[] } | null>(null);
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
  /** поля письмових відповідей, відкриті зараз у викладача (WrittenAnswerWatch) */
  const waKeys = useRef(new Set<string>());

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
    const keys = key ? [key] : [...new Set([...frames().map((f) => f.dataset.wwLive ?? ''), ...waKeys.current])].filter(Boolean);
    for (const k of keys) void sendRef.current({ k: 'need-st', key: k, to: tabRef.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Яку вкладку учня дивимось. Раніше перемикались щоразу, як поточна вкладка ховалась (учень
   * глянув у телефон, перейшов у Zoom), — з перезавантаженням усіх вправ і стрибком на сторінку
   * іншої вкладки; дві вкладки по черзі ховались — і викладача кидало туди-сюди (Юра, 15.12).
   * Тепер тримаємось поточної, поки вона жива й у лекції; на іншу переходимо лише тоді, коли
   * поточна схована довше за TAB_HIDDEN_MS, а інша вкладка з лекцією перед очима.
   */
  const lastAll = useRef<Presence[]>([]);
  const hiddenSince = useRef<number | null>(null);
  const lostSince = useRef<number | null>(null);
  /** `cn` поточної вкладки учня (скільки разів її канал перепідписувався) */
  const lastCn = useRef<number | undefined>(undefined);
  const studentRef = useRef<Presence | null>(null);
  const recheck = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trackRef = useRef<(p: Presence) => void>(() => undefined);
  const choose = (all: Presence[]) => {
    lastAll.current = all;
    if (recheck.current) {
      clearTimeout(recheck.current);
      recheck.current = null;
    }
    const mine = all.find((p) => p.role === 'student' && p.tab && p.tab === tabRef.current && p.mode === 'lesson');
    let s: Presence | null = null;
    if (mine) {
      if (mine.vis !== false) hiddenSince.current = null;
      else hiddenSince.current ??= Date.now();
      const other = all.find((p) => p.role === 'student' && p.tab !== mine.tab && p.mode === 'lesson' && p.vis !== false);
      const hiddenFor = hiddenSince.current === null ? 0 : Date.now() - hiddenSince.current;
      if (other && hiddenFor >= TAB_HIDDEN_MS) s = pickStudent(all);
      else {
        s = mine;
        if (other && hiddenSince.current !== null) recheck.current = setTimeout(() => choose(lastAll.current), TAB_HIDDEN_MS - hiddenFor + 50);
      }
    } else {
      s = pickStudent(all);
      // Поточна вкладка на мить зникла з присутності (у учня перепідключився канал: мережа, телефон
      // заснув, оновився токен; або перепідключився сам викладач). Раніше блокнот одразу розмонтовувався
      // й монтувався знову — «оновлює всю сторінку» (Юра, 15.12). Тепер чекаємо LOST_GRACE_MS.
      if (tabRef.current && !(s?.mode === 'lesson' && s.tab)) {
        lostSince.current ??= Date.now();
        const lostFor = Date.now() - lostSince.current;
        if (lostFor < LOST_GRACE_MS) {
          recheck.current = setTimeout(() => choose(lastAll.current), LOST_GRACE_MS - lostFor + 50);
          return;
        }
      }
    }
    lostSince.current = null;
    const prev = studentRef.current;
    studentRef.current = s;
    setStudent(s);
    const tab = s?.mode === 'lesson' ? s.tab : undefined;
    // та сама вкладка учня перепідключилась (обрив інтернету, телефон заснув): поки зв'язку не було,
    // її зміни до нас не доходили, а нових може й не бути — просимо повний стан, щойно вона знову бачить нас
    const cn = tab && tab === tabRef.current ? s?.cn : undefined;
    if (cn !== undefined && lastCn.current !== undefined && cn !== lastCn.current) {
      for (const ms of [1500, 4000]) setTimeout(() => askState(), ms);
    }
    lastCn.current = tab ? s?.cn : undefined;
    if (tab !== tabRef.current) {
      const hadTab = !!tabRef.current;
      tabRef.current = tab;
      hiddenSince.current = null;
      storeRef.current.clear(); // стан іншої вкладки — чужий
      trackRef.current(presence()); // скажемо учневі, яку вкладку дивимось — шле лише вона
      const norm = (x?: string) => (x ?? '').replace(/\/+$/, '');
      if (tab && hadTab && prev?.mode === 'lesson' && norm(prev.path) === norm(s?.path)) {
        // та сама лекція в новій вкладці (учень оновив сторінку): блокнот не перемонтовуємо,
        // лише просимо в нової вкладки повний стан — коли вона вже побачить, що її дивляться
        for (const ms of [1500, 4000]) setTimeout(() => askState(), ms);
      } else {
        setGen((g) => g + 1);
        // вікна вправ після перемонтування просять стан одразу — учень міг ще не побачити, що його
        // дивляться (і промовчати); повторюємо, коли побачить
        if (tab) for (const ms of [1500, 4000]) setTimeout(() => askState(), ms);
      }
    }
  };
  useEffect(() => () => {
    if (recheck.current) clearTimeout(recheck.current);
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
      if (m.key.startsWith(WA_LIVE)) {
        window.dispatchEvent(new CustomEvent(WA_STATE_EVENT, { detail: { key: m.key, d: cur.d ?? null } }));
        return;
      }
      push(m.key, m.s ?? {}, m.full);
    },
    onPresence: (all) => choose(all),
  });
  trackRef.current = track;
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

  // поле письмової відповіді змонтувалось: віддаємо те, що вже прийшло, і просимо в учня свіже
  useEffect(() => {
    const onHello = (e: Event) => {
      const key = (e as CustomEvent<{ key?: string }>).detail?.key;
      if (typeof key !== 'string' || !key.startsWith(WA_LIVE)) return;
      waKeys.current.add(key);
      const d = storeRef.current.get(key)?.d;
      if (d) window.dispatchEvent(new CustomEvent(WA_STATE_EVENT, { detail: { key, d } }));
      askState(key);
    };
    window.addEventListener(WA_HELLO_EVENT, onHello);
    return () => window.removeEventListener(WA_HELLO_EVENT, onHello);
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
  // учень оновив вкладку після зміни лекції — беремо нову версію й тут (раз на кожну версію)
  const triedSig = useRef<string | undefined>(undefined);
  const stuSig = inLesson ? student?.sig : undefined;
  useEffect(() => {
    if (!lecturePath) return;
    if (lesson?.path === lecturePath) {
      if (!stuSig || !lesson.sig || stuSig === lesson.sig || triedSig.current === stuSig) return;
      triedSig.current = stuSig;
    }
    let off = false;
    // сторінки мовою учня: переклад може сховати блок (@hide) — номери сторінок мають збігатися з його
    fetch(`/api/teacher/live-lesson?path=${encodeURIComponent(lecturePath)}${student?.lang ? `&lang=${encodeURIComponent(student.lang)}` : ''}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { slug?: string; title?: string; sig?: string; pages?: BookPage[] } | null) => {
        if (off || !d?.pages?.length) return;
        setLesson({ path: lecturePath, slug: d.slug, title: d.title ?? '', sig: d.sig, pages: d.pages });
        setView(null);
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [lecturePath, lesson?.path, lesson?.sig, stuSig]);

  const slug = inLesson ? lessonSlugOf(student?.path) : null;
  // сторінки чужої (попередньої) лекції не показуємо, поки вантажиться нова
  const pages = lesson && lesson.path === lecturePath ? lesson.pages : [];
  // місце учня — за ключем сторінки: номер у нього інший, якщо вкладка відкрита до зміни лекції.
  // Ключа немає зовсім — вкладка зі старим кодом, її номеру вірити не можна
  const oldTab = inLesson && typeof student?.pg === 'number' && !student.pk;
  const byKey = student?.pk ? pages.findIndex((p) => p.key === student.pk) : -1;
  const studentPg = byKey >= 0 ? byKey : null;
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
  // Сторінку учня беремо, лише коли вона простояла FOLLOW_SETTLE_MS: учень гортає кілька сторінок
  // підряд чи прокручує домашку — викладача переносить один раз, туди, де учень зупинився.
  const prevPg = useRef<number | null>(null);
  useEffect(() => {
    if (studentPg === null) return;
    const id = setTimeout(() => {
      const moved = prevPg.current !== null && prevPg.current !== studentPg;
      prevPg.current = studentPg;
      if (followRef.current && moved && viewRef.current !== null) {
        setView(null);
        goPage(studentPg);
      } else if (viewRef.current === null) goPage(studentPg);
    }, prevPg.current === null ? 0 : FOLLOW_SETTLE_MS);
    return () => clearTimeout(id);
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
            <h1 className="ww-watch-name">
              <Link href={card}>{name}</Link>
            </h1>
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
                  oldTab ? t('в учня ще стара версія лекції — оновиться сама на наступній вправі') : t('сторінка учня ще невідома')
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

      {away && inLesson && (
        <div className="ww-watch-away" role="status">
          {t('Ти на сторінці {a}, учень — на {b}.', { a: cur + 1, b: (studentPg ?? 0) + 1 })}
          <button type="button" className="ww-btn ww-btn-sm ww-btn-accent" onClick={() => jump(null)}>
            👁 {t('До учня')}
          </button>
        </div>
      )}

      <div>
        {status && <p className="ww-live-status">{status}</p>}
        {own && inLesson && (
          <div ref={stageRef} className="ww-live-own">
            <div className="lp-root">
              <LessonPager
                key={`${gen}-${lecturePath}-${lesson?.sig ?? ''}`}
                slug={lesson?.slug ?? slug ?? ''}
                pages={pages}
                initial={cur}
                hasHomework={false}
                doneHref={null}
                watch
                onPage={(i) => setView(i)}
                goto={goto}
                student={studentPg}
                wordsFor={studentId}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
