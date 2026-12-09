'use client';

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FS_PX, MAX_TEXT, clampZoom, elH, extOf, inFrame, openUrl, type BoardEl, type Viewport } from '@/lib/board/types';
import { useT } from '@/i18n/client';
import { domToMarkup, plainLen, toHtml } from '@/lib/board/rich';

type Gesture =
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number; moved: boolean; onEmpty: boolean }
  | { kind: 'pinch'; d0: number; z0: number; wx: number; wy: number }
  | { kind: 'drag'; ids: string[]; sx: number; sy: number; orig: Map<string, { x: number; y: number }>; moved: boolean }
  | { kind: 'resize'; id: string; sx: number; sy: number; w0: number; h0: number }
  | { kind: 'band'; sx: number; sy: number; add?: boolean };

const DBL_MS = 400;

// на сервері layout-ефект не потрібен (і лише лякає попередженням)
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

type ItemProps = {
  el: BoardEl;
  selected: boolean;
  editing: boolean;
  editable: boolean;
  onText: (id: string, text: string) => void;
  onDone: () => void;
  onGrow: (id: string, h: number) => void;
};

function caretToEnd(n: HTMLElement) {
  const sel = window.getSelection();
  if (!sel) return;
  const r = document.createRange();
  r.selectNodeContents(n);
  r.collapse(false);
  sel.removeAllRanges();
  sel.addRange(r);
}

/**
 * Поле редагування на місці стікера (як у Miro): займає весь прямокутник, текст переноситься в його межах,
 * а коли не вміщується — стікер сам росте вниз. Ctrl/⌘+B і Ctrl/⌘+I — жирний і курсив.
 */
function Editor({ el, onText, onDone, onGrow }: { el: BoardEl; onText: (id: string, text: string) => void; onDone: () => void; onGrow: (id: string, h: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const startedAt = useRef(Date.now());
  const elRef = useRef(el);
  elRef.current = el;

  const grow = useCallback(() => {
    const n = ref.current;
    const cur = elRef.current;
    if (!n || cur.t !== 'note') return;
    if (n.scrollHeight > cur.h + 1) onGrow(cur.id, Math.ceil(n.scrollHeight));
  }, [onGrow]);

  // поле некероване: вміст виставляємо один раз, далі ним керує браузер
  useIsoLayoutEffect(() => {
    const n = ref.current;
    if (!n) return;
    n.innerHTML = toHtml(elRef.current.text);
    n.focus();
    caretToEnd(n);
    grow();
    // після подвійного кліку браузер ще може забрати фокус (mousedown) — повертаємо
    const again = () => {
      if (document.activeElement !== n) {
        n.focus();
        caretToEnd(n);
      }
    };
    const t1 = setTimeout(again, 0);
    const t2 = setTimeout(again, 160);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ліміт символів: не даємо вводити понад MAX_TEXT
  useEffect(() => {
    const n = ref.current;
    if (!n) return;
    const onBefore = (e: InputEvent) => {
      if (!e.inputType.startsWith('insert')) return;
      const sel = window.getSelection();
      const selected = sel && !sel.isCollapsed ? sel.toString().length : 0;
      if (plainLen(domToMarkup(n)) - selected >= MAX_TEXT) e.preventDefault();
    };
    n.addEventListener('beforeinput', onBefore);
    return () => n.removeEventListener('beforeinput', onBefore);
  }, []);

  const read = () => {
    const n = ref.current;
    if (!n) return;
    onText(elRef.current.id, domToMarkup(n));
    grow();
  };

  return (
    <div
      ref={ref}
      className="ww-bel-edit"
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      spellCheck={false}
      style={{ fontSize: Math.max(16, FS_PX[el.fs]) }}
      onInput={read}
      onBlur={() => {
        // фокус, який щойно забрав сам клік по стікеру, — не вихід із редагування
        if (Date.now() - startedAt.current < 300) {
          const n = ref.current;
          if (n) setTimeout(() => (n.focus(), caretToEnd(n)), 0);
          return;
        }
        onDone();
      }}
      onPaste={(e) => {
        e.preventDefault();
        const txt = e.clipboardData.getData('text/plain');
        const n = ref.current;
        const room = n ? Math.max(0, MAX_TEXT - plainLen(domToMarkup(n))) : 0;
        if (txt && room) document.execCommand('insertText', false, txt.slice(0, room));
      }}
      onDrop={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        e.stopPropagation();
        const mod = e.ctrlKey || e.metaKey;
        const k = e.key.toLowerCase();
        if (e.key === 'Escape') {
          e.preventDefault();
          onDone();
        } else if (mod && !e.shiftKey && !e.altKey && (k === 'b' || k === 'i')) {
          e.preventDefault();
          document.execCommand(k === 'b' ? 'bold' : 'italic');
        } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          document.execCommand('insertLineBreak');
        }
      }}
    />
  );
}

export function fmtSize(b: number): string {
  if (!b) return '';
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  return `${(b / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`;
}

/** Картка документа на дошці (і в списку учня): значок формату, назва, «Відкрити» в новій вкладці */
export function FileCard({ name, src, size }: { name: string; src: string; size: number }) {
  const t = useT();
  const ext = extOf(name).toUpperCase() || 'FILE';
  return (
    <>
      <span className="ww-file-ico" data-ext={ext.toLowerCase()} aria-hidden="true">
        {ext.slice(0, 4)}
      </span>
      <span className="ww-file-meta">
        <span className="ww-file-name" title={name}>
          {name}
        </span>
        <span className="ww-file-sub">{[ext, fmtSize(size)].filter(Boolean).join(' · ')}</span>
      </span>
      <a data-open="1" className="ww-file-open" href={openUrl(src, name)} target="_blank" rel="noopener noreferrer">
        {t('Відкрити')}
      </a>
    </>
  );
}

/** Один елемент; перемальовується лише тоді, коли змінився він сам (React.memo) */
const Item = memo(function Item({ el, selected, editing, editable, onText, onDone, onGrow }: ItemProps) {
  const fs = FS_PX[el.fs];
  const textRef = useRef<HTMLDivElement>(null);
  const html = useMemo(() => toHtml(el.text), [el.text]);
  const style: React.CSSProperties = {
    transform: `translate(${el.x}px, ${el.y}px)`,
    width: el.w,
    fontSize: fs,
    zIndex: el.z,
    ...(el.t === 'note' ? { height: el.h, background: `var(--ww-note-${el.c})` } : {}),
    ...(el.t === 'frame' ? { height: el.h, ['--fr' as string]: `var(--ww-note-${el.c})` } : {}),
  };
  // текст не вміщується в стікер (змінили шрифт, ширину) — стікер підростає
  const noteH = el.t === 'note' ? el.h : 0;
  useIsoLayoutEffect(() => {
    if (!editable || editing || el.t !== 'note') return;
    const n = textRef.current;
    if (!n) return;
    const need = Math.ceil(n.scrollHeight) + 20;
    if (need > noteH + 1) onGrow(el.id, need);
  }, [editable, editing, el.t, noteH, el.w, el.fs, el.text, el.id, onGrow]);

  if (el.t === 'img' || el.t === 'file') {
    const box: React.CSSProperties = { transform: style.transform, width: el.w, height: el.h, zIndex: el.z };
    return (
      <div data-el={el.id} className={`ww-bel is-${el.t}${selected ? ' is-sel' : ''}`} style={box}>
        {el.t === 'img' ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={el.src} alt={el.name} draggable={false} decoding="async" />
        ) : (
          <FileCard name={el.name} src={el.src} size={el.size} />
        )}
        {editable && selected && <span data-resize="1" className="ww-bel-resize" aria-hidden="true" />}
      </div>
    );
  }

  if (el.t === 'frame') {
    // рамка: саме поле прозоре для кліків (крізь нього виділяють і тягнуть стікери), хапають її за назву
    return (
      <div data-frame={el.id} className={`ww-bel is-frame${selected ? ' is-sel' : ''}${editing ? ' is-editing' : ''}`} style={style}>
        <div data-el={el.id} className="ww-frame-title" style={{ fontSize: Math.max(14, Math.round(fs * 0.8)) }}>
          {editing ? (
            <Editor el={el} onText={onText} onDone={onDone} onGrow={onGrow} />
          ) : html ? (
            <span dangerouslySetInnerHTML={{ __html: html }} />
          ) : (
            <span className="ww-frame-ph">{editable ? 'Rama' : ''}</span>
          )}
        </div>
        {editable && selected && !editing && <span data-el={el.id} data-resize="1" className="ww-bel-resize" aria-hidden="true" />}
      </div>
    );
  }

  const body = editing ? (
    <Editor el={el} onText={onText} onDone={onDone} onGrow={onGrow} />
  ) : html ? (
    <div ref={textRef} className="ww-bel-text" dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <div ref={textRef} className="ww-bel-text">{editable ? '…' : ''}</div>
  );
  return (
    <div data-el={el.id} className={`ww-bel is-${el.t}${selected ? ' is-sel' : ''}${editing ? ' is-editing' : ''}`} style={style}>
      {body}
      {editable && selected && el.t === 'note' && !editing && <span data-resize="1" className="ww-bel-resize" aria-hidden="true" />}
    </div>
  );
});

export type BoardProps = {
  els: BoardEl[];
  vp: Viewport;
  onVp: (vp: Viewport) => void;
  editable: boolean;
  sel: Set<string>;
  setSel: (s: Set<string>) => void;
  editing: string | null;
  setEditing: (id: string | null) => void;
  /** commit=false — промітний рух (перетягування), true — фінал (потрапляє в історію) */
  onChange?: (next: BoardEl[], commit: boolean) => void;
  onAddAt?: (x: number, y: number) => void;
  /** режим «стікер на курсорі» (клавіша N): колір привида; null — вимкнено */
  placing?: string | null;
  /** клік на дошці в режимі розміщення (світові координати центру нового стікера) */
  onPlace?: (x: number, y: number) => void;
  /** правий клік у режимі розміщення */
  onCancelPlace?: () => void;
  /** плавний рух в'юпорта (учень «за викладачем») */
  smooth?: boolean;
  /** заборонити рух полем (учень, що слідує за викладачем) */
  lockView?: boolean;
  onSize?: (w: number, h: number) => void;
  /** файли, перетягнуті на дошку (світові координати точки, куди кинули) */
  onFiles?: (files: File[], x: number, y: number) => void;
};

/**
 * Поле дошки: DOM, не canvas. Світ — один div з transform translate+scale; елементи — absolute з transform.
 * Лише pointer events (миша, палець, стилус): 1 вказівник — рух/перетягування, 2 — пінч-масштаб,
 * Shift+рамка — виділення, подвійний клік/тап по порожньому — новий стікер, по елементу — редагування.
 */
export function Board({ els, vp, onVp, editable, sel, setSel, editing, setEditing, onChange, onAddAt, placing, onPlace, onCancelPlace, smooth, lockView, onSize, onFiles }: BoardProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gest = useRef<Gesture | null>(null);
  const last = useRef({ id: '', t: 0, x: 0, y: 0 });
  const live = useRef({ els, vp, sel, editing, onChange, onVp, onAddAt, setSel, setEditing, lockView, editable, placing, onPlace, onCancelPlace });
  live.current = { els, vp, sel, editing, onChange, onVp, onAddAt, setSel, setEditing, lockView, editable, placing, onPlace, onCancelPlace };
  // «привид» стікера під курсором (локальні координати поля) і остання відома позиція курсора
  const hover = useRef<{ x: number; y: number } | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null);
  const [band, setBand] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const spaceDown = useRef(false);
  const [spaceMode, setSpaceMode] = useState(false);
  useEffect(() => {
    if (!editable) return;
    const isField = (n: EventTarget | null) => {
      const el = n as HTMLElement | null;
      return !!el && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
    };
    const dn = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || isField(e.target)) return;
      e.preventDefault();
      if (!spaceDown.current) {
        spaceDown.current = true;
        setSpaceMode(true);
      }
    };
    const upk = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      spaceDown.current = false;
      setSpaceMode(false);
    };
    window.addEventListener('keydown', dn);
    window.addEventListener('keyup', upk);
    return () => {
      window.removeEventListener('keydown', dn);
      window.removeEventListener('keyup', upk);
    };
  }, [editable]);

  const rectOf = () => stageRef.current!.getBoundingClientRect();
  const toLocal = (e: { clientX: number; clientY: number }) => {
    const r = rectOf();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toWorld = (p: { x: number; y: number }, v: Viewport) => ({ x: (p.x - v.x) / v.zoom, y: (p.y - v.y) / v.zoom });

  useEffect(() => {
    const el = stageRef.current;
    if (!el || !onSize) return;
    const ro = new ResizeObserver(() => onSize(el.clientWidth, el.clientHeight));
    ro.observe(el);
    onSize(el.clientWidth, el.clientHeight);
    return () => ro.disconnect();
  }, [onSize]);

  // колесо: Ctrl/⌘ (і пінч на трекпаді) — масштаб до курсора, інакше — рух полем
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const L = live.current;
      e.preventDefault();
      if (L.lockView) return;
      const r = el.getBoundingClientRect();
      const p = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (e.ctrlKey || e.metaKey) {
        const z = clampZoom(L.vp.zoom * Math.exp(-e.deltaY * 0.01));
        const w = { x: (p.x - L.vp.x) / L.vp.zoom, y: (p.y - L.vp.y) / L.vp.zoom };
        L.onVp({ zoom: z, x: p.x - w.x * z, y: p.y - w.y * z });
      } else L.onVp({ ...L.vp, x: L.vp.x - e.deltaX, y: L.vp.y - e.deltaY });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const startPan = (p: { x: number; y: number }, onEmpty: boolean) => {
    gest.current = { kind: 'pan', sx: p.x, sy: p.y, vx: live.current.vp.x, vy: live.current.vp.y, moved: false, onEmpty };
  };

  // вийти з редагування кліком повз поле: браузер не завжди шле blur, тож фіксуємо правку самі
  const endEdit = () => {
    const L = live.current;
    L.setEditing(null);
    L.onChange?.(L.els, true);
  };

  useEffect(() => {
    setGhost(placing ? hover.current : null);
  }, [placing]);

  const down = (e: React.PointerEvent) => {
    const L = live.current;
    const target = e.target as HTMLElement;
    if (L.placing && L.editable) {
      // режим «стікер на курсорі»: лівий клік кладе стікер, правий скасовує
      e.preventDefault();
      if (e.pointerType === 'mouse' && e.button === 2) return L.onCancelPlace?.();
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const w = toWorld(toLocal(e), L.vp);
      last.current = { id: '', t: 0, x: 0, y: 0 };
      L.onPlace?.(w.x, w.y);
      return;
    }
    if (target.closest('[contenteditable="true"]')) return;
    // «Відкрити» на картці документа — звичайне посилання, без жестів дошки
    if (target.closest('a[data-open]')) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    // рух полем мишею: середня чи права кнопка або затиснутий пробіл (як у Miro); лівою по порожньому — рамка виділення
    const mousePan = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || spaceDown.current);
    stageRef.current!.setPointerCapture(e.pointerId);
    const p = toLocal(e);
    ptrs.current.set(e.pointerId, p);

    if (ptrs.current.size === 2) {
      if (L.lockView) return;
      const [a, b] = [...ptrs.current.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const w = toWorld(mid, L.vp);
      gest.current = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: L.vp.zoom, wx: w.x, wy: w.y };
      return;
    }
    if (ptrs.current.size > 2) return;

    const elNode = target.closest('[data-el]') as HTMLElement | null;
    const id = elNode?.dataset.el ?? null;
    const now = Date.now();
    const world = toWorld(p, L.vp);

    // подвійний клік/тап
    const lt = last.current;
    const isDbl = now - lt.t < DBL_MS && Math.hypot(lt.x - p.x, lt.y - p.y) < 24 && lt.id === (id ?? '');
    last.current = { id: id ?? '', t: now, x: p.x, y: p.y };
    const hitEl = id ? L.els.find((x) => x.id === id) : undefined;
    if (isDbl && hitEl?.t === 'file') {
      // подвійний клік по документу — відкрити його (і викладачеві, і учневі)
      last.current.t = 0;
      window.open(openUrl(hitEl.src, hitEl.name), '_blank', 'noopener');
      return;
    }
    if (isDbl && L.editable && hitEl?.t !== 'img') {
      last.current.t = 0;
      e.preventDefault();
      if (id) {
        L.setSel(new Set([id]));
        L.setEditing(id);
      } else L.onAddAt?.(world.x, world.y);
      return;
    }

    if (target.dataset.resize && id && L.editable) {
      const el = L.els.find((x) => x.id === id);
      if (el && el.t !== 'text') gest.current = { kind: 'resize', id, sx: p.x, sy: p.y, w0: el.w, h0: el.h };
      return;
    }
    if (mousePan && !L.lockView) {
      if (L.editing) endEdit();
      startPan(p, false);
      setPanning(true);
      return;
    }
    if (id && L.editable) {
      let ids: string[];
      if (e.shiftKey) {
        const n = new Set(L.sel);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        L.setSel(n);
        ids = [...n];
      } else if (L.sel.has(id)) ids = [...L.sel];
      else {
        L.setSel(new Set([id]));
        ids = [id];
      }
      if (L.editing && L.editing !== id) endEdit();
      // рамка їде разом з усім, що в ній лежить
      const frames = L.els.filter((x) => x.t === 'frame' && ids.includes(x.id));
      if (frames.length) {
        const inner = L.els.filter((x) => !ids.includes(x.id) && frames.some((f) => inFrame(x, f))).map((x) => x.id);
        ids = [...ids, ...inner];
      }
      const orig = new Map(L.els.filter((x) => ids.includes(x.id)).map((x) => [x.id, { x: x.x, y: x.y }]));
      gest.current = { kind: 'drag', ids, sx: p.x, sy: p.y, orig, moved: false };
      return;
    }
    if (!id && L.editable && (e.shiftKey || e.pointerType === 'mouse')) {
      if (L.editing) endEdit();
      gest.current = { kind: 'band', sx: p.x, sy: p.y, add: e.shiftKey };
      return;
    }
    if (L.editing) endEdit();
    if (L.lockView) return;
    startPan(p, !id);
    setPanning(true);
  };

  const move = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' || live.current.placing) {
      const h = toLocal(e);
      hover.current = h;
      if (live.current.placing) setGhost(h);
    }
    if (!ptrs.current.has(e.pointerId)) return;
    const L = live.current;
    const p = toLocal(e);
    ptrs.current.set(e.pointerId, p);
    const g = gest.current;
    if (!g) return;
    if (g.kind === 'pinch') {
      if (ptrs.current.size < 2) return;
      const [a, b] = [...ptrs.current.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const z = clampZoom((g.z0 * (Math.hypot(a.x - b.x, a.y - b.y) || 1)) / g.d0);
      L.onVp({ zoom: z, x: mid.x - g.wx * z, y: mid.y - g.wy * z });
    } else if (g.kind === 'pan') {
      const dx = p.x - g.sx;
      const dy = p.y - g.sy;
      if (!g.moved && Math.hypot(dx, dy) > 4) g.moved = true;
      if (g.moved) L.onVp({ ...L.vp, x: g.vx + dx, y: g.vy + dy });
    } else if (g.kind === 'drag') {
      const dx = (p.x - g.sx) / L.vp.zoom;
      const dy = (p.y - g.sy) / L.vp.zoom;
      if (!g.moved && Math.hypot(dx, dy) * L.vp.zoom < 4) return;
      g.moved = true;
      L.onChange?.(
        L.els.map((x) => {
          const o = g.orig.get(x.id);
          return o ? { ...x, x: Math.round(o.x + dx), y: Math.round(o.y + dy) } : x;
        }),
        false
      );
    } else if (g.kind === 'resize') {
      const dx = (p.x - g.sx) / L.vp.zoom;
      const dy = (p.y - g.sy) / L.vp.zoom;
      L.onChange?.(
        L.els.map((x) =>
          x.id === g.id && x.t === 'note'
            ? { ...x, w: Math.max(100, Math.round(g.w0 + dx)), h: Math.max(70, Math.round(g.h0 + dy)) }
            : x.id === g.id && x.t === 'frame'
              ? { ...x, w: Math.max(160, Math.round(g.w0 + dx)), h: Math.max(120, Math.round(g.h0 + dy)) }
              : x.id === g.id && x.t === 'img'
                ? (() => {
                    // картинка тягнеться без спотворення: тримаємо пропорції за більшим зсувом
                    const r = g.h0 / g.w0;
                    const w = Math.max(60, Math.round(Math.abs(dx) >= Math.abs(dy) ? g.w0 + dx : (g.h0 + dy) / r));
                    return { ...x, w, h: Math.round(w * r) };
                  })()
                : x.id === g.id && x.t === 'file'
                  ? { ...x, w: Math.min(640, Math.max(200, Math.round(g.w0 + dx))) }
                  : x
        ),
        false
      );
    } else if (g.kind === 'band') {
      setBand({ x: Math.min(g.sx, p.x), y: Math.min(g.sy, p.y), w: Math.abs(p.x - g.sx), h: Math.abs(p.y - g.sy) });
    }
  };

  const up = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) return;
    const L = live.current;
    ptrs.current.delete(e.pointerId);
    const g = gest.current;
    if (g?.kind === 'drag') {
      if (g.moved) L.onChange?.(L.els, true);
    } else if (g?.kind === 'resize') L.onChange?.(L.els, true);
    else if (g?.kind === 'band') {
      if (!band || (band.w < 4 && band.h < 4)) {
        // простий клік по порожньому — зняти виділення
        if (!g.add) L.setSel(new Set());
      } else {
        const a = toWorld({ x: band.x, y: band.y }, L.vp);
        const b = toWorld({ x: band.x + band.w, y: band.y + band.h }, L.vp);
        // стікер і текст — досить зачепити; рамку — лише коли обведена повністю
        const hit = L.els
          .filter((x) =>
            x.t === 'frame'
              ? x.x >= a.x && x.y >= a.y && x.x + x.w <= b.x && x.y + elH(x) <= b.y
              : x.x < b.x && x.x + x.w > a.x && x.y < b.y && x.y + elH(x) > a.y
          )
          .map((x) => x.id);
        L.setSel(new Set(g.add ? [...L.sel, ...hit] : hit));
      }
    } else if (g?.kind === 'pan' && !g.moved && g.onEmpty && !e.shiftKey) L.setSel(new Set());
    setBand(null);
    if (g?.kind === 'pinch' && ptrs.current.size === 1) {
      // один палець лишився — продовжуємо рух полем без стрибка
      const [p] = [...ptrs.current.values()];
      startPan(p, false);
      return;
    }
    if (ptrs.current.size === 0) {
      gest.current = null;
      setPanning(false);
    }
  };

  const onText = useCallback((id: string, text: string) => {
    const L = live.current;
    L.onChange?.(L.els.map((x) => (x.id === id ? { ...x, text } : x)), false);
  }, []);
  const onDone = useCallback(() => {
    const L = live.current;
    L.setEditing(null);
    L.onChange?.(L.els, true);
  }, []);
  // кілька стікерів можуть захотіти вирости в одному кадрі — збираємо й застосовуємо разом
  const growQ = useRef(new Map<string, number>());
  const onGrow = useCallback((id: string, h: number) => {
    const q = growQ.current;
    const first = q.size === 0;
    q.set(id, h);
    if (!first) return;
    queueMicrotask(() => {
      const L = live.current;
      const m = new Map(q);
      q.clear();
      let changed = false;
      const next = L.els.map((x) => {
        const nh = m.get(x.id);
        if (x.t === 'note' && nh !== undefined && nh > x.h) {
          changed = true;
          return { ...x, h: nh };
        }
        return x;
      });
      if (changed) L.onChange?.(next, false);
    });
  }, []);

  // рамки завжди під стікерами
  const sorted = [...els].sort((a, b) => (a.t === 'frame' ? 0 : 1) - (b.t === 'frame' ? 0 : 1) || a.z - b.z);
  return (
    <div
      ref={stageRef}
      className={`ww-board-stage${panning ? ' is-panning' : ''}${editable ? ' is-editable' : ''}${placing ? ' is-placing' : ''}${spaceMode ? ' is-space' : ''}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerLeave={() => {
        hover.current = null;
        setGhost(null);
      }}
      onContextMenu={(e) => {
        // права кнопка рухає поле — меню браузера не потрібне
        if (live.current.placing || live.current.editable) e.preventDefault();
      }}
      onPointerUp={up}
      onPointerCancel={up}
      onDragOver={(e) => {
        if (!onFiles || !editable || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(e) => {
        if (!onFiles || !editable || !e.dataTransfer.files.length) return;
        e.preventDefault();
        const w = toWorld(toLocal(e), live.current.vp);
        onFiles([...e.dataTransfer.files], w.x, w.y);
      }}
      data-testid="board-stage"
    >
      <div
        className={`ww-board-world${smooth && !panning ? ' is-smooth' : ''}`}
        style={{ transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})` }}
      >
        {sorted.map((el) => (
          <Item key={el.id} el={el} selected={sel.has(el.id)} editing={editing === el.id} editable={editable} onText={onText} onDone={onDone} onGrow={onGrow} />
        ))}
      </div>
      {placing && ghost && (
        <div
          className="ww-board-ghost"
          aria-hidden="true"
          data-testid="board-ghost"
          style={{ left: ghost.x - 90 * vp.zoom, top: ghost.y - 65 * vp.zoom, width: 180 * vp.zoom, height: 130 * vp.zoom, background: `var(--ww-note-${placing})` }}
        />
      )}
      {band && <div className="ww-board-band" style={{ left: band.x, top: band.y, width: band.w, height: band.h }} />}
    </div>
  );
}
