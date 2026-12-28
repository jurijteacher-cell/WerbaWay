'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Minus, Paperclip, User, UserMinus, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useT } from '@/i18n/client';
import { Switch } from '@/components/ui/Switch';
import { Toolbar, type ToolbarItem } from '@/components/ui/Toolbar';
import { sendDock } from '@/lib/board/dock-send';
import {
  FS_PX,
  HISTORY,
  MAX_ELS,
  NOTE_COLORS,
  diffOps,
  fitViewport,
  newId,
  type BoardEl,
  type BoardMsg,
  type FontSize,
  type NoteColor,
  type Viewport,
  bbox,
  FRAME_PAD,
  MAX_PDF_PAGES,
  MAX_TEXT,
} from '@/lib/board/types';
import { clampMarkup, isAll, serialize, toggleAll } from '@/lib/board/rich';
import { UploadError, uploadForBoard, type Placed } from '@/lib/board/upload';
import type { ChatRow } from '@/lib/dock/protocol';
import { Board } from './Board';
import { useBoardChannel } from './BoardChannel';

export type ViewerInfo = { id: string; name: string };
export type ViewerStatus = 'invited' | 'accepted' | 'declined';
type Viewer = ViewerInfo & { addedAt: string; status: ViewerStatus };

const COLOR_LABEL: Record<NoteColor, string> = { violet: 'Бузковий', sky: 'Блакитний', pink: 'Рожевий', mint: 'М’ятний', lemon: 'Лимонний' };
const SIZES: FontSize[] = ['S', 'M', 'L', 'XL'];
/** чи є в елемента текст (картинка й документ — без тексту: їх не правлять і не форматують) */
const hasText = (e: BoardEl) => e.t !== 'img' && e.t !== 'file';

export function TeacherBoard({
  initial,
  students,
  viewers: v0,
  addId,
}: {
  initial: { els: BoardEl[]; vp: Viewport | null; follow: boolean; rev: number };
  students: ViewerInfo[];
  viewers: Viewer[];
  addId?: string;
}) {
  const t = useT();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [els, setEls] = useState<BoardEl[]>(initial.els);
  const [vp, setVpState] = useState<Viewport>(initial.vp ?? { x: 40, y: 40, zoom: 1 });
  const [follow, setFollowState] = useState(initial.follow);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [color, setColor] = useState<NoteColor>('violet');
  const [viewers, setViewers] = useState<Viewer[]>(v0);
  const [panel, setPanel] = useState(false);
  const [q, setQ] = useState('');
  const [conflict, setConflict] = useState(false);
  const [limitHint, setLimitHint] = useState(false);
  const [fmt, setFmt] = useState({ b: false, i: false });
  const [placing, setPlacing] = useState(false);
  const [upload, setUpload] = useState<{ name: string; pct: number } | null>(null);
  const [fileMsg, setFileMsg] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [, bump] = useState(0);

  const elsRef = useRef(initial.els);
  const vpRef = useRef(vp);
  const followRef = useRef(follow);
  const rev = useRef(initial.rev);
  const sent = useRef(initial.els);
  const committed = useRef(initial.els);
  const hist = useRef<BoardEl[][]>([]);
  const fut = useRef<BoardEl[][]>([]);
  const size = useRef({ w: 0, h: 0 });
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const peersRef = useRef(0);

  const { link, peers, send } = useBoardChannel({ enabled: true, presence: null, onMessage: () => undefined });
  peersRef.current = peers.length;
  const sendRef = useRef(send);
  sendRef.current = send;

  /* ── збереження ── */
  /** в'юпорт разом із розміром вікна: учень за ним вписує той самий шматок дошки у свій екран */
  const vpOut = () => ({ ...vpRef.current, w: size.current.w || undefined, h: size.current.h || undefined });
  const body = () => ({ els: elsRef.current, vp: vpOut(), follow: followRef.current, rev: rev.current });
  const saveNow = useCallback(async () => {
    saveTimer.current = null;
    const b = body();
    const { data, error } = await supabase
      .from('teacher_board')
      .update({ ...b, updated_at: new Date().toISOString() })
      .eq('id', 1)
      .lte('rev', b.rev)
      .select('rev');
    if (!error && !data?.length) setConflict(true);
    else if (!error) dirty.current = false;
  }, [supabase]);
  const scheduleSave = useCallback(() => {
    dirty.current = true;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void saveNow(), 800);
  }, [saveNow]);

  // закриття вкладки / перехід у фон: останні зміни не губимо (fetch keepalive)
  useEffect(() => {
    const beacon = () => {
      if (!dirty.current && !flushTimer.current) return;
      flush();
      try {
        void fetch('/api/board', { method: 'PUT', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body()) });
      } catch {
        /* нічого не вдієш */
      }
    };
    const onVis = () => document.visibilityState === 'hidden' && beacon();
    window.addEventListener('pagehide', beacon);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', beacon);
      document.removeEventListener('visibilitychange', onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── зміни → глядачам ── */
  const flush = useCallback(() => {
    if (flushTimer.current) clearTimeout(flushTimer.current);
    flushTimer.current = null;
    const ops = diffOps(sent.current, elsRef.current);
    if (!ops.length) return;
    sent.current = elsRef.current;
    rev.current += 1;
    if (peersRef.current) void sendRef.current({ k: 'bd-ops', rev: rev.current, ops });
    scheduleSave();
  }, [scheduleSave]);

  const change = useCallback(
    (next: BoardEl[], commit: boolean) => {
      elsRef.current = next;
      setEls(next);
      if (commit) {
        if (committed.current !== next) {
          hist.current.push(committed.current);
          if (hist.current.length > HISTORY) hist.current.shift();
          fut.current = [];
          committed.current = next;
          bump((n) => n + 1);
        }
        flush();
      } else if (!flushTimer.current) flushTimer.current = setTimeout(flush, 100);
    },
    [flush]
  );

  const undo = useCallback(() => {
    const prev = hist.current.pop();
    if (!prev) return;
    fut.current.push(elsRef.current);
    committed.current = prev;
    elsRef.current = prev;
    setEls(prev);
    setSel(new Set());
    setEditing(null);
    flush();
    bump((n) => n + 1);
  }, [flush]);
  const redo = useCallback(() => {
    const next = fut.current.pop();
    if (!next) return;
    hist.current.push(elsRef.current);
    committed.current = next;
    elsRef.current = next;
    setEls(next);
    setSel(new Set());
    setEditing(null);
    flush();
    bump((n) => n + 1);
  }, [flush]);

  /* ── в'юпорт ── */
  const onVp = useCallback(
    (v: Viewport) => {
      vpRef.current = v;
      setVpState(v);
      if (followRef.current && !vpTimer.current)
        vpTimer.current = setTimeout(() => {
          vpTimer.current = null;
          if (peersRef.current) void sendRef.current({ k: 'bd-vp', vp: vpOut() });
        }, 100);
      scheduleSave();
    },
    [scheduleSave]
  );
  const setFollow = (v: boolean) => {
    followRef.current = v;
    setFollowState(v);
    void send({ k: 'bd-follow', follow: v });
    if (v) void send({ k: 'bd-vp', vp: vpOut() });
    scheduleSave();
  };
  const fit = () => onVp(fitViewport(elsRef.current, size.current.w, size.current.h));
  const onSize = useCallback((w: number, h: number) => {
    size.current = { w, h };
    if (followRef.current && peersRef.current) void sendRef.current({ k: 'bd-vp', vp: { ...vpRef.current, w, h } });
  }, []);

  // новий глядач підключився → пишемо поточний стан у БД одразу (він читає знімок звідти)
  useEffect(() => {
    if (peers.length) {
      flush();
      void saveNow();
      if (followRef.current) void sendRef.current({ k: 'bd-vp', vp: vpOut() });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peers.length]);

  /* ── додати елементи ── */
  const maxZ = () => elsRef.current.reduce((m, e) => Math.max(m, e.z), 0);
  const centerWorld = () => {
    const v = vpRef.current;
    return { x: (size.current.w / 2 - v.x) / v.zoom, y: (size.current.h / 2 - v.y) / v.zoom };
  };
  const canAdd = () => {
    if (elsRef.current.length >= MAX_ELS) {
      setLimitHint(true);
      return false;
    }
    setLimitHint(false);
    return true;
  };
  const addNote = useCallback(
    (wx?: number, wy?: number) => {
      if (!canAdd()) return;
      const c = wx === undefined ? centerWorld() : { x: wx, y: wy! };
      const el: BoardEl = { id: newId(), t: 'note', x: Math.round(c.x - 90), y: Math.round(c.y - 65), w: 180, h: 130, c: color, text: '', fs: 'M', z: maxZ() + 1 };
      setPlacing(false);
      change([...elsRef.current, el], true);
      setSel(new Set([el.id]));
      setEditing(el.id);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [change, color]
  );
  const addText = () => {
    if (!canAdd()) return;
    const c = centerWorld();
    const el: BoardEl = { id: newId(), t: 'text', x: Math.round(c.x - 120), y: Math.round(c.y - 20), w: 240, text: '', fs: 'L', z: maxZ() + 1 };
    change([...elsRef.current, el], true);
    setSel(new Set([el.id]));
    setEditing(el.id);
  };
  /** Рамка (як frame у Miro): обводить виділене, а без виділення — порожня в центрі екрана. Лягає під стікери. */
  const addFrame = useCallback(() => {
    if (!canAdd()) return;
    const inside = elsRef.current.filter((e) => sel.has(e.id) && e.t !== 'frame');
    const box = bbox(inside);
    const minZ = elsRef.current.reduce((m, e) => Math.min(m, e.z), 0);
    const c = centerWorld();
    const r = box
      ? { x: box.x - FRAME_PAD, y: box.y - FRAME_PAD, w: box.w + FRAME_PAD * 2, h: box.h + FRAME_PAD * 2 }
      : { x: c.x - 260, y: c.y - 170, w: 520, h: 340 };
    const el: BoardEl = { id: newId(), t: 'frame', x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), c: color, text: '', fs: 'M', z: minZ - 1 };
    change([...elsRef.current, el], true);
    setSel(new Set([el.id]));
    setEditing(el.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, color, change]);
  const selEls = () => elsRef.current.filter((e) => sel.has(e.id));
  const remove = useCallback(() => {
    if (!sel.size) return;
    change(elsRef.current.filter((e) => !sel.has(e.id)), true);
    setSel(new Set());
  }, [sel, change]);
  const duplicate = useCallback(() => {
    const src = elsRef.current.filter((e) => sel.has(e.id));
    if (!src.length || elsRef.current.length + src.length > MAX_ELS) return setLimitHint(true);
    let z = maxZ();
    const copies = src.map((e) => ({ ...e, id: newId(), x: e.x + 24, y: e.y + 24, z: ++z }) as BoardEl);
    change([...elsRef.current, ...copies], true);
    setSel(new Set(copies.map((c) => c.id)));
  }, [sel, change]);
  const recolor = (c: NoteColor) => {
    setColor(c);
    if (sel.size) change(elsRef.current.map((e) => (sel.has(e.id) && (e.t === 'note' || e.t === 'frame') ? { ...e, c } : e)), true);
  };
  const cycleSize = () => {
    const first = selEls().find(hasText);
    if (!first) return;
    const next = SIZES[(SIZES.indexOf(first.fs) + 1) % SIZES.length];
    change(elsRef.current.map((e) => (sel.has(e.id) && hasText(e) ? { ...e, fs: next } : e)), true);
  };
  const clearAll = () => {
    if (!elsRef.current.length || !window.confirm(t('Стерти всю дошку? Це не можна відновити'))) return;
    hist.current = [];
    fut.current = [];
    committed.current = [];
    change([], true);
    setSel(new Set());
    bump((n) => n + 1);
  };

  /* ── файли: кнопка, буфер обміну, перетягування ── */
  /** розкласти завантажене на дошці навколо точки (cx, cy); PDF — сторінки в ряд у рамці з назвою файлу */
  const place = useCallback(
    (items: Placed[], cx: number, cy: number, title?: string) => {
      const v = vpRef.current;
      let z = maxZ();
      const made: BoardEl[] = [];
      if (title !== undefined) {
        const PW = 420;
        const GAP = 24;
        const cols = Math.min(5, items.length);
        const rows: number[] = [];
        const dims = items.map((it) => (it.kind === 'img' ? { w: PW, h: Math.round((PW * it.h) / Math.max(1, it.w)) } : { w: PW, h: 72 }));
        dims.forEach((d, i) => {
          const r = Math.floor(i / cols);
          rows[r] = Math.max(rows[r] ?? 0, d.h);
        });
        const totalW = cols * PW + (cols - 1) * GAP;
        const totalH = rows.reduce((a, b) => a + b, 0) + (rows.length - 1) * GAP;
        const x0 = Math.round(cx - totalW / 2);
        const y0 = Math.round(cy - totalH / 2);
        items.forEach((it, i) => {
          const r = Math.floor(i / cols);
          const x = x0 + (i % cols) * (PW + GAP);
          const y = y0 + rows.slice(0, r).reduce((a, b) => a + b + GAP, 0);
          if (it.kind === 'img') made.push({ id: newId(), t: 'img', x, y, w: PW, h: dims[i].h, src: it.src, name: it.name, text: '', fs: 'M', z: ++z });
        });
        const minZ = elsRef.current.reduce((m, e) => Math.min(m, e.z), 0);
        const name = clampMarkup(serialize([{ t: title.slice(0, 120), b: false, i: false }]), MAX_TEXT);
        made.unshift({ id: newId(), t: 'frame', x: x0 - FRAME_PAD, y: y0 - FRAME_PAD, w: totalW + FRAME_PAD * 2, h: totalH + FRAME_PAD * 2, c: color, text: name, fs: 'M', z: minZ - 1 });
      } else {
        // картинка — не більша за ~60% екрана і не більша за 520×420 на дошці
        const maxW = Math.min(520, (size.current.w * 0.6) / v.zoom || 520);
        const maxH = Math.min(420, (size.current.h * 0.6) / v.zoom || 420);
        items.forEach((it, i) => {
          const off = i * 28;
          if (it.kind === 'img') {
            const k = Math.min(1, maxW / it.w, maxH / it.h);
            const w = Math.max(40, Math.round(it.w * k));
            const h = Math.max(30, Math.round(it.h * k));
            made.push({ id: newId(), t: 'img', x: Math.round(cx - w / 2) + off, y: Math.round(cy - h / 2) + off, w, h, src: it.src, name: it.name, text: '', fs: 'M', z: ++z });
          } else {
            made.push({ id: newId(), t: 'file', x: Math.round(cx - 150) + off, y: Math.round(cy - 36) + off, w: 300, h: 72, src: it.src, name: it.name, size: it.size, text: '', fs: 'M', z: ++z });
          }
        });
      }
      if (elsRef.current.length + made.length > MAX_ELS) return setLimitHint(true);
      change([...elsRef.current, ...made], true);
      setSel(new Set(made.filter((e) => e.t !== 'frame').map((e) => e.id)));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [change, color]
  );

  const busyRef = useRef(false);
  const addFiles = useCallback(
    async (files: File[], at?: { x: number; y: number }) => {
      if (!files.length || busyRef.current) return;
      if (!canAdd()) return;
      busyRef.current = true;
      setFileMsg(null);
      let n = 0;
      try {
        for (const f of files.slice(0, 10)) {
          const c = at ?? centerWorld();
          setUpload({ name: f.name || t('картинка'), pct: 0 });
          try {
            const r = await uploadForBoard(supabase, f, (d, total) => setUpload({ name: f.name, pct: Math.round((d / total) * 100) }));
            place(r.items, c.x + n * 36, c.y + n * 36, r.title);
            if (r.truncated) setFileMsg(t('З PDF додано перші {n} сторінок.', { n: MAX_PDF_PAGES }));
            n++;
          } catch (err) {
            const code = err instanceof UploadError ? err.message : 'upload';
            setFileMsg(
              code === 'type'
                ? t('Такий файл не підходить: лише картинки, PDF і документи (Word, PowerPoint, Excel).')
                : code === 'size'
                  ? t('Файл завеликий: до 25 МБ.')
                  : t('Не вдалося завантажити «{name}». Спробуйте ще раз.', { name: f.name || t('картинка') })
            );
          }
        }
      } finally {
        busyRef.current = false;
        setUpload(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [supabase, place]
  );
  const onFiles = useCallback((files: File[], x: number, y: number) => void addFiles(files, { x, y }), [addFiles]);

  // Ctrl+V на дошці: файл чи картинка з буфера → на дошку; звичайний текст → новий стікер
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tg = e.target as HTMLElement | null;
      if (editing || tg?.isContentEditable || tg?.tagName === 'INPUT' || tg?.tagName === 'TEXTAREA') return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) {
        e.preventDefault();
        void addFiles(files);
        return;
      }
      const txt = e.clipboardData?.getData('text/plain')?.trim();
      if (!txt || !canAdd()) return;
      e.preventDefault();
      const c = centerWorld();
      const el: BoardEl = {
        id: newId(), t: 'note', x: Math.round(c.x - 110), y: Math.round(c.y - 65), w: 220, h: 130, c: color,
        text: clampMarkup(serialize([{ t: txt, b: false, i: false }]), MAX_TEXT), fs: 'M', z: maxZ() + 1,
      };
      change([...elsRef.current, el], true);
      setSel(new Set([el.id]));
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, addFiles, change, color]);

  /* ── жирний / курсив ── */
  // у режимі редагування діє на виділений шматок (браузерна команда), інакше — на весь текст виділених елементів
  const applyFmt = useCallback(
    (flag: 'b' | 'i') => {
      if (editing) {
        document.execCommand(flag === 'b' ? 'bold' : 'italic');
        setFmt({ b: document.queryCommandState('bold'), i: document.queryCommandState('italic') });
        return;
      }
      if (!sel.size) return;
      change(elsRef.current.map((e) => (sel.has(e.id) && hasText(e) ? { ...e, text: toggleAll(e.text, flag) } : e)), true);
    },
    [editing, sel, change]
  );
  useEffect(() => {
    if (!editing) return;
    const on = () => setFmt({ b: document.queryCommandState('bold'), i: document.queryCommandState('italic') });
    document.addEventListener('selectionchange', on);
    return () => document.removeEventListener('selectionchange', on);
  }, [editing]);

  /* ── клавіатура ── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (editing || tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.shiftKey && !e.altKey && (e.key.toLowerCase() === 'b' || e.key.toLowerCase() === 'i')) {
        if (!sel.size) return;
        e.preventDefault();
        applyFmt(e.key.toLowerCase() as 'b' | 'i');
      } else if (e.code === 'KeyN' && !mod && !e.altKey && !e.shiftKey && !e.repeat) {
        // N (будь-яка розкладка): стікер «прилипає» до курсора, клік на дошці кладе його
        e.preventDefault();
        setPlacing((p) => !p);
      } else if (e.code === 'KeyF' && !mod && !e.altKey && !e.shiftKey && !e.repeat) {
        // F: рамка навколо виділеного
        e.preventDefault();
        addFrame();
      } else if ((e.key === 'Enter' || e.key === 'F2') && sel.size === 1) {
        // виділений елемент — Enter відкриває текст для правки (те саме, що подвійний клік)
        const one = elsRef.current.find((x) => sel.has(x.id));
        if (!one || !hasText(one)) return;
        e.preventDefault();
        setEditing(one.id);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        remove();
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicate();
      } else if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (e.key === 'Escape') {
        setPlacing(false);
        setSel(new Set());
        setPanel(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editing, sel, remove, duplicate, undo, redo, applyFmt]);

  /* ── глядачі ── */
  // Запрошення, а не примусове відкриття: учень бачить «Викладач запрошує вас на дошку» і сам приймає чи відмовляє.
  // Відмовився — можна запросити знову, і повідомлення прийде ще раз.
  const invite = useCallback(
    async (s: ViewerInfo) => {
      const { error } = await supabase
        .from('board_viewers')
        .upsert({ student_id: s.id, status: 'invited', added_at: new Date().toISOString(), responded_at: null });
      if (error) return;
      setViewers((p) => {
        const row: Viewer = { ...s, addedAt: new Date().toISOString(), status: 'invited' };
        return p.some((v) => v.id === s.id) ? p.map((v) => (v.id === s.id ? row : v)) : [...p, row];
      });
      const { data: me } = await supabase.auth.getUser();
      let chat: ChatRow | null = null;
      if (me.user) {
        const { data } = await supabase
          .from('class_messages')
          .insert({ student_id: s.id, sender_id: me.user.id, sender_role: 'teacher', kind: 'board', body: t('Викладач запрошує вас на дошку'), meta: { action: 'invite' } })
          .select()
          .single();
        chat = (data as ChatRow | null) ?? null;
      }
      await sendDock(supabase, s.id, [{ k: 'bd-invite' }, ...(chat ? [{ k: 'chat' as const, m: chat }] : [])]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [supabase]
  );
  const removeViewer = useCallback(
    async (id: string) => {
      const { error } = await supabase.from('board_viewers').delete().eq('student_id', id);
      if (error) return;
      setViewers((p) => p.filter((v) => v.id !== id));
      void sendRef.current({ k: 'bd-kick', uid: id });
      void sendDock(supabase, id, [{ k: 'bd-kick' }]);
    },
    [supabase]
  );

  // відповіді учнів (прийняв / відмовився) приходять у БД — підтягуємо, поки дошка відкрита
  const refreshViewers = useCallback(async () => {
    const { data } = await supabase.from('board_viewers').select('student_id, added_at, status');
    if (!data) return;
    const names = new Map(students.map((s) => [s.id, s.name]));
    setViewers(
      data.map((v) => ({
        id: v.student_id as string,
        name: names.get(v.student_id as string) ?? '—',
        addedAt: v.added_at as string,
        status: ((v.status as ViewerStatus | null) ?? 'accepted') as ViewerStatus,
      }))
    );
  }, [supabase, students]);
  useEffect(() => {
    const tick = () => document.visibilityState === 'visible' && void refreshViewers();
    const timer = setInterval(tick, 6000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [refreshViewers]);

  const addedOnce = useRef(false);
  useEffect(() => {
    if (!addId || addedOnce.current) return;
    addedOnce.current = true;
    const s = students.find((x) => x.id === addId);
    const cur = v0.find((v) => v.id === addId);
    // «Дошка» з картки учня: запрошуємо, якщо ще не запрошений або раніше відмовився
    if (s && (!cur || cur.status === 'declined')) void invite(s);
    setPanel(true);
  }, [addId, students, v0, invite]);

  const online = new Set(peers.map((p) => p.uid));
  const stale = viewers.filter((v) => Date.now() - new Date(v.addedAt).getTime() > 12 * 3600 * 1000);
  const candidates = students.filter((s) => !viewers.some((v) => v.id === s.id) && s.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 30);

  // дошка відкривається окремою вкладкою, тож «Закрити» закриває вкладку (незбережене дописує pagehide);
  // якщо браузер не дозволив — повертаємось у кабінет
  const closeBoard = () => {
    window.close();
    setTimeout(() => router.push('/teacher/students'), 300);
  };

  const hasSel = sel.size > 0;
  const picked = selEls();
  const fmtB = editing ? fmt.b : picked.length > 0 && picked.every((e) => isAll(e.text, 'b'));
  const fmtI = editing ? fmt.i : picked.length > 0 && picked.every((e) => isAll(e.text, 'i'));
  const items: ToolbarItem[] = [
    { id: 'note', label: t('Стікер'), node: <button type="button" className="ww-btn ww-btn-primary ww-btn-sm" onClick={() => addNote()} title={`${t('Стікер')} (N)`} data-testid="board-add-note">{t('＋ Стікер')}</button> },
    {
      id: 'colors',
      label: t('Колір стікера'),
      node: (
        <span className="ww-board-colors" role="group" aria-label={t('Колір стікера')}>
          {NOTE_COLORS.map((c) => (
            <button key={c} type="button" className="ww-board-color" style={{ background: `var(--ww-note-${c})` }} aria-pressed={color === c} aria-label={t(COLOR_LABEL[c])} title={t(COLOR_LABEL[c])} onClick={() => recolor(c)} />
          ))}
        </span>
      ),
    },
    { id: 'text', label: t('Текст'), node: <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={addText}>{t('Т Текст')}</button> },
    {
      id: 'frame',
      label: t('Рамка'),
      node: (
        <button
          type="button"
          className="ww-btn ww-btn-secondary ww-btn-sm"
          onClick={addFrame}
          title={hasSel ? `${t('Обвести виділене рамкою')} (F)` : `${t('Рамка')} (F)`}
          data-testid="board-add-frame"
        >
          ⬚ {hasSel && picked.some((e) => e.t !== 'frame') ? t('Обвести рамкою') : t('Рамка')}
        </button>
      ),
    },
    {
      id: 'file',
      label: t('Файл'),
      node: (
        <button
          type="button"
          className="ww-btn ww-btn-secondary ww-btn-sm"
          onClick={() => fileInput.current?.click()}
          disabled={!!upload}
          title={t('Картинка, PDF чи документ. Можна й вставити з буфера: Ctrl+V')}
          data-testid="board-add-file"
        >
          <Paperclip size={15} aria-hidden="true" style={{ display: 'inline', verticalAlign: '-2px' }} /> {t('Файл')}
        </button>
      ),
    },
    { id: 'size', label: t('Розмір шрифту'), node: <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" disabled={!hasSel} onClick={cycleSize} title={t('Розмір шрифту')}>Aa{hasSel && selEls()[0] ? ` ${selEls()[0].fs}` : ''}</button> },
    {
      id: 'bold',
      label: t('Жирний'),
      node: (
        <button
          type="button"
          className={`ww-btn ww-btn-sm ${fmtB ? 'ww-btn-accent' : 'ww-btn-secondary'}`}
          disabled={!editing && !hasSel}
          aria-pressed={fmtB}
          title={`${t('Жирний')} (Ctrl+B)`}
          aria-label={t('Жирний')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyFmt('b')}
          data-testid="board-bold"
        >
          <b>B</b>
        </button>
      ),
    },
    {
      id: 'italic',
      label: t('Курсив'),
      node: (
        <button
          type="button"
          className={`ww-btn ww-btn-sm ${fmtI ? 'ww-btn-accent' : 'ww-btn-secondary'}`}
          disabled={!editing && !hasSel}
          aria-pressed={fmtI}
          title={`${t('Курсив')} (Ctrl+I)`}
          aria-label={t('Курсив')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyFmt('i')}
          data-testid="board-italic"
        >
          <i>I</i>
        </button>
      ),
    },
    { id: 'dup', label: t('Дублювати'), node: <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" disabled={!hasSel} onClick={duplicate}>{t('Дублювати')}</button> },
    { id: 'del', label: t('Видалити'), node: <button type="button" className="ww-btn ww-btn-danger ww-btn-sm" disabled={!hasSel} onClick={remove}>{t('Видалити')}</button> },
    { id: 'undo', label: t('Скасувати дію'), node: <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" disabled={!hist.current.length} onClick={undo} aria-label={t('Скасувати дію')}>↶</button> },
    { id: 'redo', label: t('Повернути дію'), node: <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" disabled={!fut.current.length} onClick={redo} aria-label={t('Повернути дію')}>↷</button> },
    { id: 'fit', label: t('Вмістити все'), node: <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={fit}>{t('Вмістити все')}</button> },
    { id: 'follow', label: t('Вести за мною'), node: <Switch checked={follow} onChange={setFollow} label={t('Вести за мною')} /> },
    {
      id: 'viewers',
      label: t('Глядачі'),
      node: (
        <button type="button" className={`ww-btn ww-btn-sm ${panel ? 'ww-btn-accent' : 'ww-btn-secondary'}`} aria-expanded={panel} onClick={() => setPanel((o) => !o)} data-testid="board-viewers">
          {t('Глядачі')} ({viewers.length})
        </button>
      ),
    },
    { id: 'clear', label: t('Очистити'), node: <button type="button" className="ww-btn ww-btn-danger ww-btn-sm" onClick={clearAll}>{t('Очистити')}</button> },
  ];

  return (
    <div className="ww-boardscreen" data-testid="teacher-board">
      <div className="ww-boardscreen-bar">
        <div className="ww-bar">
          <Toolbar items={items} />
          {/* поза Toolbar: ці дві кнопки ніколи не ховаються в «Ще» */}
          <div className="ww-board-exit">
            <Link href="/teacher/students" className="ww-btn ww-btn-secondary ww-btn-sm" aria-label={t('Згорнути')} title={t('Згорнути дошку й повернутись у кабінет')} data-testid="board-minimize">
              <Minus size={16} aria-hidden="true" />
              <span>{t('Згорнути')}</span>
            </Link>
            <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={closeBoard} aria-label={t('Закрити')} title={t('Закрити вкладку з дошкою')} data-testid="board-close">
              <X size={16} aria-hidden="true" />
              <span>{t('Закрити')}</span>
            </button>
          </div>
        </div>
      </div>
      <div className="ww-boardscreen-main">
        <Board
          els={els}
          vp={vp}
          onVp={onVp}
          editable
          sel={sel}
          setSel={setSel}
          editing={editing}
          setEditing={setEditing}
          onChange={change}
          onAddAt={addNote}
          placing={placing ? color : null}
          onPlace={addNote}
          onCancelPlace={() => setPlacing(false)}
          onSize={onSize}
          onFiles={onFiles}
        />
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept="image/*,application/pdf,.pdf,.doc,.docx,.odt,.rtf,.txt,.ppt,.pptx,.odp,.xls,.xlsx,.ods,.csv"
          onChange={(e) => {
            const fs = [...(e.target.files ?? [])];
            e.target.value = '';
            void addFiles(fs);
          }}
          data-testid="board-file-input"
        />
        {upload && (
          <p className="ww-dock-offline ww-board-placehint" role="status" data-testid="board-upload">
            {t('Завантажую «{name}»…', { name: upload.name })}
            {upload.pct > 0 ? ` ${upload.pct}%` : ''}
          </p>
        )}
        {!upload && fileMsg && (
          <p className="ww-dock-offline ww-board-placehint" role="status">
            {fileMsg}{' '}
            <button type="button" className="underline" onClick={() => setFileMsg(null)}>
              {t('Зрозуміло')}
            </button>
          </p>
        )}
        {placing && (
          <p className="ww-dock-offline ww-board-placehint" role="status" data-testid="board-place-hint">
            {t('Клікни на дошці, щоб розмістити стікер. Esc — скасувати')}
          </p>
        )}
        {link === 'offline' && <p className="ww-dock-offline" style={{ position: 'absolute', left: 12, bottom: 12 }}>{t('Немає зв’язку — перепідключаюсь. Зміни зберігаються.')}</p>}
        {limitHint && <p className="ww-dock-offline" style={{ position: 'absolute', left: 12, top: 12 }}>{t('Ліміт — 300 елементів. Очистіть дошку.')}</p>}
        {conflict && (
          <p className="ww-dock-offline" style={{ position: 'absolute', left: 12, top: 12 }}>
            {t('Дошку змінили на іншому пристрої.')}{' '}
            <button type="button" className="underline" onClick={() => window.location.reload()}>{t('Оновити')}</button>
          </p>
        )}
        {/* збоку: чоловічок відкриває й згортає меню учнів */}
        <button
          type="button"
          className={`ww-board-people${panel ? ' is-open' : ''}`}
          aria-expanded={panel}
          aria-label={t('Учні на дошці')}
          title={t('Учні на дошці')}
          onClick={() => setPanel((o) => !o)}
          data-testid="board-people"
        >
          <User size={22} aria-hidden="true" />
          {viewers.length > 0 && <span className="ww-dock-badge">{viewers.length > 9 ? '9+' : viewers.length}</span>}
        </button>
        {panel && (
          <div className="ww-menu ww-board-viewers" style={{ top: 62, right: 10 }} role="dialog" aria-label={t('Глядачі')}>
            <div className="ww-board-viewers-head">
              <p className="ww-label">{t('Учні на дошці')}</p>
              <button type="button" className="ww-board-close" onClick={() => setPanel(false)} aria-label={t('Згорнути')} title={t('Згорнути')} data-testid="board-people-close">
                <X size={18} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
            {viewers.length === 0 && <p className="ww-dock-menu-date">{t('Поки нікого. Запроси учня нижче.')}</p>}
            {viewers.map((v) => (
              <div key={v.id} className="ww-board-viewer-row" data-status={v.status}>
                <i
                  className={`ww-board-dot${v.status === 'accepted' && online.has(v.id) ? ' is-on' : ''}`}
                  title={v.status === 'accepted' ? (online.has(v.id) ? t('онлайн') : t('не в мережі')) : v.status === 'invited' ? t('Чекає відповіді') : t('Відмовився')}
                />
                <span className="min-w-0 flex-1 truncate">
                  {v.name}
                  {v.status === 'invited' && <em className="ww-board-state"> · {t('чекає відповіді')}</em>}
                  {v.status === 'declined' && <em className="ww-board-state is-no"> · {t('відмовився')}</em>}
                </span>
                {v.status !== 'accepted' && (
                  <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => void invite(v)} data-testid="board-reinvite">
                    {v.status === 'declined' ? t('Запросити знову') : t('Нагадати')}
                  </button>
                )}
                <button type="button" className="ww-board-kick" onClick={() => void removeViewer(v.id)} aria-label={t('Прибрати {name}', { name: v.name })} title={t('Прибрати {name}', { name: v.name })}>
                  <UserMinus size={16} aria-hidden="true" />
                </button>
              </div>
            ))}
            {stale.length > 0 && <p className="ww-dock-menu-date">{t('Давно додані: {names} — прибрати?', { names: stale.map((s) => s.name).join(', ') })}</p>}
            {viewers.length > 1 && (
              <button type="button" className="ww-btn ww-btn-ghost ww-btn-sm" onClick={() => viewers.forEach((v) => void removeViewer(v.id))}>{t('Прибрати всіх')}</button>
            )}
            <p className="ww-label" style={{ padding: '8px 8px 4px' }}>{t('Запросити учня')}</p>
            <input className="ww-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Пошук за іменем')} aria-label={t('Пошук за іменем')} />
            {candidates.map((s) => (
              <div key={s.id} className="ww-board-viewer-row">
                <span>{s.name}</span>
                <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => void invite(s)}>{t('Запросити')}</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
