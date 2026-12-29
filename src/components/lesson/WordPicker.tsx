'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookPlus, X } from 'lucide-react';
import { useT } from '@/i18n/client';
import { wordAtPoint, wordFromSelection, type Picked } from '@/lib/word-at';
import { flyWord } from '@/lib/word-comet';

type Toast =
  | { k: 'busy'; id: number; text: string }
  | { k: 'ok'; id: number; text: string; tr: string; wordId: string; dup: boolean; more?: boolean; chatId?: string }
  | { k: 'gone'; id: number; text: string }
  | { k: 'err'; id: number; text: string; limit: boolean; retry?: Picked };

const EVENTS = ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend'] as const;
/** після вибору слова ще мить глушимо click того самого дотику — інакше він «відповів» би у вправі */
const SWALLOW_MS = 450;
/** довгий дотик на кнопці вправи: довше за звичайну відповідь і за системне виділення (500 мс) */
const HOLD_MS = 600;
/** кнопки керування — не текст лекції: подвійний клік по «Sprawdź» нічого не пропонує */
const CONTROLS = '.nb-btn, .ww-btn, .nb-idx, .nb-rate, .nb-num, .lp-turn, .lp-pagebar, .lp-donebar, a[href]';

/** сторінка лекції і вікна її вправ (той самий домен); чужі вікна (YouTube, Quizlet) недоступні */
function lessonDocs(): Document[] {
  const out = [document];
  document.querySelectorAll<HTMLIFrameElement>('.lp-book iframe').forEach((f) => {
    try {
      if (f.contentDocument?.body) out.push(f.contentDocument);
    } catch {
      /* чужий сайт */
    }
  });
  return out;
}

/** прямокутник слова в координатах вікна лекції */
function rectOf(p: Picked) {
  const r = p.range.getBoundingClientRect();
  const frame = p.range.startContainer.ownerDocument?.defaultView?.frameElement;
  const o = frame ? frame.getBoundingClientRect() : { left: 0, top: 0 };
  return { left: r.left + o.left, top: r.top + o.top, right: r.right + o.left, bottom: r.bottom + o.top, empty: !r.width && !r.height };
}

/**
 * Будь-яке слово лекції → «Мої колоди», не перериваючи навчання (docs/CLASS_TOOLS_CHANGELOG.md, 29.12.2026):
 *  — виділив слово (подвійний клік, довгий дотик) → поруч маленька кнопка «У колоду»; на кнопках вправ так само;
 *  — кнопка «У колоду» внизу → один дотик до будь-якого слова, навіть на кнопці вправи: вправа його не отримує.
 * Збереження — у фоні, підтвердження — рядок унизу, що зникає сам. Без вікон і форм.
 * `showTr` — чи показувати переклад: у вправах і на іспиті ні, щоб кнопка не стала підказкою.
 * `studentId` — «Дивитися учня»: слово, яке вибрав викладач, іде в колоду цього учня й карткою в чат.
 */
export function WordPicker({ slug, pageKey, showTr, studentId }: { slug: string; pageKey: string; showTr: boolean; studentId?: string }) {
  const t = useT();
  const [mode, setMode] = useState(false);
  const [sel, setSel] = useState<Picked | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [miss, setMiss] = useState(false);
  const [ready, setReady] = useState(false);
  const seq = useRef(0);
  const inflight = useRef(new Set<string>());
  const pillRef = useRef<HTMLButtonElement>(null);
  /** слово взято з кнопки (подвійний клік / довгий дотик), а не з виділення */
  const tapped = useRef(false);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => setReady(true), []);
  // перегорнули сторінку — вибір і режим скидаються
  useEffect(() => {
    setMode(false);
    tapped.current = false;
    setSel(null);
  }, [pageKey]);
  useEffect(() => setMiss(false), [mode]);
  useEffect(() => {
    if (!toast || toast.k === 'busy') return;
    const id = setTimeout(() => setToast(null), toast.k === 'err' ? 7000 : toast.k === 'gone' ? 1800 : 4500);
    return () => clearTimeout(id);
  }, [toast]);

  const add = useCallback(
    async (p: Picked) => {
      const key = p.text.toLowerCase();
      if (inflight.current.has(key)) return;
      inflight.current.add(key);
      const id = ++seq.current;
      // новіше слово вже показало свій рядок — старий його не перебиває
      const show = (x: Toast) => id === seq.current && setToast(x);
      setToast({ k: 'busy', id, text: p.text });
      // «ще раз» після збою: слово вже могло зникнути з екрана — без польоту
      const at = rectOf(p);
      if (!at.empty) flyWord(p.text, at);
      try {
        const r = await fetch('/api/words/quick', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: p.text, sentence: p.sentence, slug, studentId }),
        });
        const j = (await r.json().catch(() => null)) as { word?: { id: string; term: string }; tr?: string; dup?: boolean; more?: boolean; chat?: { id: string } | null } | null;
        if (!r.ok || !j?.word) {
          show({ k: 'err', id, text: p.text, limit: r.status === 429, retry: p });
        } else {
          show({ k: 'ok', id, text: j.word.term, tr: j.tr ?? '', wordId: j.word.id, dup: !!j.dup, more: !!j.more, chatId: j.chat?.id });
          // док викладача покаже картку слова й розішле її учневі
          if (j.chat) window.dispatchEvent(new CustomEvent('ww:word-chat', { detail: j.chat }));
          if (!j.dup || j.more) window.dispatchEvent(new CustomEvent('ww:words-changed'));
          // учень додав сам → викладач бачить це в себе
          if (!j.dup && !studentId) window.dispatchEvent(new CustomEvent('ww:word-added', { detail: { term: j.word.term, tr: j.tr ?? '' } }));
        }
      } catch {
        show({ k: 'err', id, text: p.text, limit: false, retry: p });
      } finally {
        inflight.current.delete(key);
      }
    },
    [slug, studentId]
  );

  async function undo(x: Extract<Toast, { k: 'ok' }>) {
    const r = await fetch(`/api/words/${x.wordId}`, { method: 'DELETE' }).catch(() => null);
    if (!r?.ok) return;
    if (x.chatId) window.dispatchEvent(new CustomEvent('ww:word-unchat', { detail: x.chatId }));
    window.dispatchEvent(new CustomEvent('ww:words-changed'));
    setToast((cur) => (cur?.id === x.id ? { k: 'gone', id: x.id, text: x.text } : cur));
  }

  /* ── виділення: на сторінці й у вікнах вправ ── */
  useEffect(() => {
    const off = new Map<Document, () => void>();
    const attach = () => {
      const docs = lessonDocs();
      for (const [d, fn] of off) if (!docs.includes(d)) (fn(), off.delete(d));
      for (const d of docs) {
        if (off.has(d)) continue;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let down = false;
        let tap: { x: number; y: number; at: number } | null = null; // де почався дотик
        let prev: { x: number; y: number; at: number } | null = null; // попередній клік мишкою
        const read = () => {
          if (tapped.current) return; // слово вибрано на кнопці вправи, виділення там немає
          const p = down ? null : wordFromSelection(d);
          // на сторінці — лише аркуш лекції, не меню сайту
          const inLesson = d !== document || !!p?.range.startContainer.parentElement?.closest('.lp-book, .lp-hero');
          setSel((cur) => (p && inLesson ? p : cur && cur.range.startContainer.ownerDocument !== d ? cur : null));
        };
        const later = (ms: number) => (clearTimeout(timer), (timer = setTimeout(read, ms)));
        const onSel = () => later(220);
        const onDown = (e: PointerEvent) => {
          if ((e.target as Element | null)?.closest?.('.ww-pick')) return;
          down = e.pointerType === 'mouse';
          tap = { x: e.clientX, y: e.clientY, at: Date.now() };
          if (tapped.current) {
            tapped.current = false;
            setSel(null);
          }
        };
        const near = (a: { x: number; y: number }, e: PointerEvent) => Math.hypot(a.x - e.clientX, a.y - e.clientY) < 8;
        /* текст кнопок (варіанти, картки, речення «Ułóż w kolejności») браузер не виділяє:
           подвійний клік або довгий дотик по ньому — те саме, що виділити слово */
        const onButton = (e: PointerEvent) => {
          const start = tap;
          tap = null;
          if (!start || !near(start, e)) return void (prev = null);
          const mouse = e.pointerType === 'mouse';
          const twice = mouse && !!prev && Date.now() - prev.at < 450 && near(prev, e);
          prev = mouse && !twice ? { x: e.clientX, y: e.clientY, at: Date.now() } : null;
          if (!twice && (mouse || Date.now() - start.at < HOLD_MS)) return;
          const el = d.elementFromPoint(e.clientX, e.clientY);
          if (!el?.closest('button, [role="button"], label') || el.closest(CONTROLS)) return;
          if (d === document && !el.closest('.lp-book')) return;
          const p = wordAtPoint(d, e.clientX, e.clientY);
          if (!p) return;
          tapped.current = true;
          setSel(p);
          if (mouse) return;
          // довгий дотик — вибір слова, а не відповідь
          const eat = (c: Event) => (c.preventDefault(), c.stopImmediatePropagation());
          d.defaultView?.addEventListener('click', eat, true);
          setTimeout(() => d.defaultView?.removeEventListener('click', eat, true), SWALLOW_MS);
        };
        const onUp = (e: PointerEvent) => {
          if (e.type === 'pointerup' && !modeRef.current && e.button === 0) onButton(e);
          else tap = null;
          if (!down) return;
          down = false;
          later(30);
        };
        d.addEventListener('selectionchange', onSel);
        d.addEventListener('pointerdown', onDown, true);
        d.addEventListener('pointerup', onUp, true);
        d.addEventListener('pointercancel', onUp, true);
        off.set(d, () => {
          clearTimeout(timer);
          d.removeEventListener('selectionchange', onSel);
          d.removeEventListener('pointerdown', onDown, true);
          d.removeEventListener('pointerup', onUp, true);
          d.removeEventListener('pointercancel', onUp, true);
        });
      }
    };
    attach();
    // load не спливає, але ловиться на фазі перехоплення: вікно вправи завантажилось / перезавантажилось
    document.addEventListener('load', attach, true);
    return () => {
      document.removeEventListener('load', attach, true);
      off.forEach((fn) => fn());
    };
  }, [pageKey]);

  /* ── місце кнопки біля виділення: під словом, бо над ним — меню телефона ── */
  useEffect(() => {
    if (!sel) {
      setPos(null);
      return;
    }
    const place = () => {
      const r = rectOf(sel);
      const w = pillRef.current?.offsetWidth ?? 120;
      const h = 40;
      const coarse = window.matchMedia('(pointer: coarse)').matches;
      const turn = document.querySelector('.lp-turn')?.getBoundingClientRect().top ?? window.innerHeight;
      if (r.empty || r.bottom < 0 || r.top > turn) return setPos(null);
      const below = r.bottom + (coarse ? 26 : 8);
      const y = below + h <= turn - 4 ? below : r.top - h - 8;
      setPos({ x: Math.min(Math.max((r.left + r.right) / 2 - w / 2, 8), document.documentElement.clientWidth - w - 8), y });
    };
    place();
    window.addEventListener('scroll', place, { passive: true, capture: true });
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [sel]);

  /* ── режим вибору: один дотик = одне слово, вправа цього дотику не бачить ── */
  const addRef = useRef(add);
  addRef.current = add;
  const swallow = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!mode) return;
    swallow.current?.();
    let start: { x: number; y: number; id: number } | null = null;
    let done = false;
    const docs = lessonDocs();
    const on = (e: Event) => {
      const target = e.target as Element | null;
      if (target?.closest?.('.ww-pick, .lp-turn')) return;
      e.stopImmediatePropagation();
      if (e.type === 'click' || e.type === 'mousedown' || e.type === 'dblclick') e.preventDefault();
      if (done) return;
      const p = e as PointerEvent;
      if (e.type === 'pointerdown') start = { x: p.clientX, y: p.clientY, id: p.pointerId };
      else if (e.type === 'pointercancel') start = null; // гортання пальцем — не вибір
      else if (e.type === 'pointerup' && start && start.id === p.pointerId) {
        const moved = Math.hypot(p.clientX - start.x, p.clientY - start.y) > 10;
        start = null;
        if (moved) return;
        const doc = target?.ownerDocument ?? document;
        const hit = wordAtPoint(doc, p.clientX, p.clientY);
        if (!hit) return setMiss(true);
        done = true;
        setMode(false);
        void addRef.current(hit);
      }
    };
    const onKey = (e: Event) => {
      if ((e as KeyboardEvent).key === 'Escape') setMode(false);
    };
    for (const d of docs) {
      for (const n of EVENTS) d.defaultView?.addEventListener(n, on, { capture: true, passive: false });
      d.addEventListener('keydown', onKey, true);
      d.documentElement.style.setProperty('cursor', 'copy');
      d.documentElement.classList.add('ww-picking');
    }
    const detach = () => {
      swallow.current = null;
      for (const d of docs) for (const n of EVENTS) d.defaultView?.removeEventListener(n, on, true);
    };
    return () => {
      for (const d of docs) {
        d.removeEventListener('keydown', onKey, true);
        d.documentElement.style.removeProperty('cursor');
        d.documentElement.classList.remove('ww-picking');
      }
      if (!done) return detach();
      const id = setTimeout(detach, SWALLOW_MS);
      swallow.current = () => (clearTimeout(id), detach());
    };
  }, [mode]);

  const addLabel = studentId ? t('Додати слово в колоду учня') : t('Додати слово в мою колоду');
  const pickSel = () => {
    if (!sel) return;
    void add(sel);
    sel.range.startContainer.ownerDocument?.getSelection()?.removeAllRanges();
    tapped.current = false;
    setSel(null);
  };

  const layer = (
    <>
      {sel && !mode && (
        <button
          ref={pillRef}
          type="button"
          className="ww-pick ww-pick-pill"
          data-testid="word-pill"
          style={pos ? { left: pos.x, top: pos.y } : { visibility: 'hidden' }}
          // не забираємо фокус і виділення з лекції
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={pickSel}
        >
          <BookPlus size={16} aria-hidden="true" /> {tapped.current ? <span className="ww-pick-word">{sel.text}</span> : null} {t('У колоду')}
        </button>
      )}
      <div className="ww-pick ww-pick-toast" role="status" aria-live="polite" data-show={mode || toast ? '' : undefined} data-hint={mode ? '' : undefined} data-testid="word-toast">
        {mode ? (
          <>
            <span>{miss ? t('Тут немає слова — торкнись самого слова') : t('Торкнись слова в лекції')}</span>
            <button type="button" className="ww-pick-x" aria-label={t('Скасувати')} onClick={() => setMode(false)}>
              <X size={16} aria-hidden="true" />
            </button>
          </>
        ) : toast?.k === 'busy' ? (
          <span>
            <b>{toast.text}</b> → {t('у колоду…')}
          </span>
        ) : toast?.k === 'ok' ? (
          <>
            <span>
              ✓ <b>{toast.text}</b>
              {showTr && toast.tr ? ` — ${toast.tr}` : ''} <small>{toast.more ? t('вже є, дописано ще одне значення') : toast.dup ? t('вже є в колоді') : studentId ? t('у колоді учня') : t('у колоді')}</small>
            </span>
            {!toast.dup && (
              <button type="button" className="ww-pick-act" onClick={() => void undo(toast)}>
                {t('Скасувати')}
              </button>
            )}
          </>
        ) : toast?.k === 'gone' ? (
          <span>{t('Прибрано з колоди')}</span>
        ) : toast?.k === 'err' ? (
          <>
            <span>
              {toast.limit ? t('На сьогодні досить нових слів — продовжиш завтра') : t('Не вдалося додати «{w}»', { w: toast.text })}
            </span>
            {!toast.limit && toast.retry && (
              <button type="button" className="ww-pick-act" onClick={() => void add(toast.retry!)}>
                {t('Ще раз')}
              </button>
            )}
          </>
        ) : null}
      </div>
    </>
  );

  return (
    <>
      <button
        type="button"
        className="lp-turn-word"
        aria-pressed={mode}
        aria-label={addLabel}
        title={addLabel}
        data-testid="word-mode"
        onClick={() => {
          tapped.current = false;
          setSel(null);
          setMode((m) => !m);
        }}
      >
        <BookPlus size={19} aria-hidden="true" />
        <span>{t('У колоду')}</span>
      </button>
      {ready && createPortal(layer, document.body)}
    </>
  );
}
