import { MAX_PLAIN, clampMarkup, lineCount } from './rich';

/**
 * Дошка викладача (docs/CLASS_TOOLS_SPEC.md §3): одна на всіх; стікери й текст.
 * Зберігається в teacher_board (els/vp/rev); живі зміни йдуть каналом `board:main` (пише лише викладач).
 */

export type NoteColor = 'violet' | 'sky' | 'pink' | 'mint' | 'lemon';
export const NOTE_COLORS: NoteColor[] = ['violet', 'sky', 'pink', 'mint', 'lemon'];

export type FontSize = 'S' | 'M' | 'L' | 'XL';
/** px: не менше 16, щоб iOS Safari не зумив сторінку на фокусі поля */
export const FS_PX: Record<FontSize, number> = { S: 16, M: 20, L: 28, XL: 40 };

export type BoardEl =
  | { id: string; t: 'note'; x: number; y: number; w: number; h: number; c: NoteColor; text: string; fs: FontSize; z: number }
  | { id: string; t: 'text'; x: number; y: number; w: number; text: string; fs: FontSize; z: number }
  /** рамка (як frame у Miro): обводить групу стікерів, тягнеться разом з усім, що всередині; text — назва */
  | { id: string; t: 'frame'; x: number; y: number; w: number; h: number; c: NoteColor; text: string; fs: FontSize; z: number }
  /** картинка (з файлу, буфера обміну чи сторінка PDF); src — публічне посилання на файл у бакеті board-files */
  | { id: string; t: 'img'; x: number; y: number; w: number; h: number; src: string; name: string; text: string; fs: FontSize; z: number }
  /** документ (Word, PowerPoint, Excel, PDF без перегляду…) — картка з назвою, відкривається в новій вкладці */
  | { id: string; t: 'file'; x: number; y: number; w: number; h: number; src: string; name: string; size: number; text: string; fs: FontSize; z: number };

/** Бакет Supabase Storage для файлів дошки (публічний: посилання випадкові, дошку бачать лише викладач і глядачі) */
export const BOARD_BUCKET = 'board-files';
/** найбільший файл, який можна покласти на дошку */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** скільки сторінок PDF розкладаємо на дошці картинками */
export const MAX_PDF_PAGES = 30;

/** розширення документів, які приймає дошка (картинки й PDF — окремо) */
export const DOC_EXT = ['doc', 'docx', 'odt', 'rtf', 'txt', 'ppt', 'pptx', 'odp', 'xls', 'xlsx', 'ods', 'csv', 'pdf'];
export const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp'];
export const extOf = (name: string) => (name.toLowerCase().match(/\.([a-z0-9]{1,6})$/)?.[1] ?? '');

/** Посилання на файл дошки — лише https (щоб у src/href не потрапило javascript: тощо) */
export const safeSrc = (s: unknown): string | null => (typeof s === 'string' && /^https:\/\/[^\s"'<>]+$/.test(s) && s.length <= 1000 ? s : null);

/** Як відкрити документ: Office-формати — через переглядач Microsoft (учень бачить файл без завантаження), решта — напряму */
export function openUrl(src: string, name: string): string {
  const e = extOf(name);
  if (['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'].includes(e)) return `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(src)}`;
  return src;
}

/** w/h — розмір вікна викладача: учень за ними вписує той самий шматок дошки у свій екран */
export type Viewport = { x: number; y: number; zoom: number; w?: number; h?: number };

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 2;
export const MAX_ELS = 300;
/** скільки символів тексту (без тегів жирного/курсиву) вміщує елемент */
export const MAX_TEXT = MAX_PLAIN;
/** межа довжини рядка з розміткою, що йде в БД/канал */
export const MAX_MARKUP = 2000;
export const HISTORY = 50;

export const boardTopic = 'board:main';
export const BOARD_EVENT = 'b';

export type BoardOp = { u: BoardEl } | { d: string };

/** Повідомлення каналу board:main */
export type BoardMsg =
  | { k: 'bd-ops'; rev: number; ops: BoardOp[] }
  | { k: 'bd-vp'; vp: Viewport }
  | { k: 'bd-follow'; follow: boolean }
  | { k: 'bd-full'; rev: number }
  | { k: 'bd-kick'; uid: string };

/** Присутність глядача на board:main */
export type BoardPresence = { uid: string; name?: string; at: number };

export const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const elH = (e: BoardEl) => (e.t !== 'text' ? e.h : Math.max(32, FS_PX[e.fs] * 1.4 * lineCount(e.text)));

/** відступ рамки навколо обведених елементів і висота її заголовка (світові px) */
export const FRAME_PAD = 32;

/** Чи лежить елемент усередині рамки (центр елемента в її межах) */
export function inFrame(e: BoardEl, f: BoardEl): boolean {
  if (e.id === f.id || e.t === 'frame') return e.t === 'frame' && e.id !== f.id && e.x >= f.x && e.y >= f.y && e.x + e.w <= f.x + f.w && e.y + elH(e) <= f.y + elH(f);
  const cx = e.x + e.w / 2;
  const cy = e.y + elH(e) / 2;
  return cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + elH(f);
}

/** Межі набору елементів */
export function bbox(els: BoardEl[]): { x: number; y: number; w: number; h: number } | null {
  if (!els.length) return null;
  const x0 = Math.min(...els.map((e) => e.x));
  const y0 = Math.min(...els.map((e) => e.y));
  const x1 = Math.max(...els.map((e) => e.x + e.w));
  const y1 = Math.max(...els.map((e) => e.y + elH(e)));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Учень «за викладачем»: той самий шматок дошки, що бачить викладач, уписаний у вікно учня.
 * На телефоні вписаний цілком він був би дрібним, тож масштаб не менший за 0,5 (або за масштаб викладача, якщо той менший) —
 * центр той самий, краї учень догортає пальцем.
 */
export function mapViewport(t: Viewport, sw: number, sh: number): Viewport {
  const tw = t.w || 1280;
  const th = t.h || 720;
  const cx = (tw / 2 - t.x) / t.zoom;
  const cy = (th / 2 - t.y) / t.zoom;
  const fit = Math.min(sw / (tw / t.zoom), sh / (th / t.zoom));
  const floor = sw < 760 ? Math.min(t.zoom, 0.5) : 0;
  const z = clampZoom(Math.max(fit, floor));
  return { zoom: z, x: sw / 2 - cx * z, y: sh / 2 - cy * z };
}

/** Що змінилось між двома наборами: нові/змінені → {u}, зниклі → {d} (порівняння за посиланням) */
export function diffOps(prev: BoardEl[], next: BoardEl[]): BoardOp[] {
  const before = new Map(prev.map((e) => [e.id, e]));
  const ops: BoardOp[] = [];
  const seen = new Set<string>();
  for (const e of next) {
    seen.add(e.id);
    if (before.get(e.id) !== e) ops.push({ u: e });
  }
  for (const e of prev) if (!seen.has(e.id)) ops.push({ d: e.id });
  return ops;
}

export function applyOps(els: BoardEl[], ops: BoardOp[]): BoardEl[] {
  const map = new Map(els.map((e) => [e.id, e]));
  for (const op of ops) {
    if ('u' in op) map.set(op.u.id, op.u);
    else map.delete(op.d);
  }
  return [...map.values()];
}

/** В'юпорт, що вміщає всі елементи в вікно w×h з відступом */
export function fitViewport(els: BoardEl[], w: number, h: number): Viewport {
  if (!els.length || w <= 0 || h <= 0) return { x: 0, y: 0, zoom: 1 };
  const x0 = Math.min(...els.map((e) => e.x));
  const y0 = Math.min(...els.map((e) => e.y));
  const x1 = Math.max(...els.map((e) => e.x + e.w));
  const y1 = Math.max(...els.map((e) => e.y + elH(e)));
  const pad = 48;
  const zoom = clampZoom(Math.min((w - pad * 2) / Math.max(1, x1 - x0), (h - pad * 2) / Math.max(1, y1 - y0), 1.25));
  return { zoom, x: (w - (x1 - x0) * zoom) / 2 - x0 * zoom, y: (h - (y1 - y0) * zoom) / 2 - y0 * zoom };
}

/** Захист від сміття з БД/каналу */
export function sanitizeEls(raw: unknown): BoardEl[] {
  if (!Array.isArray(raw)) return [];
  const out: BoardEl[] = [];
  for (const e of raw.slice(0, MAX_ELS)) {
    if (!e || typeof e !== 'object') continue;
    const o = e as Record<string, unknown>;
    if (typeof o.id !== 'string' || typeof o.x !== 'number' || typeof o.y !== 'number' || typeof o.w !== 'number') continue;
    const fs = (['S', 'M', 'L', 'XL'] as const).includes(o.fs as FontSize) ? (o.fs as FontSize) : 'M';
    const text = typeof o.text === 'string' ? clampMarkup(o.text.slice(0, MAX_MARKUP), MAX_TEXT) : '';
    const z = typeof o.z === 'number' ? o.z : 0;
    if (o.t === 'frame' && typeof o.h === 'number') {
      const c = NOTE_COLORS.includes(o.c as NoteColor) ? (o.c as NoteColor) : 'violet';
      out.push({ id: o.id, t: 'frame', x: o.x, y: o.y, w: o.w, h: o.h, c, text, fs, z });
    } else if (o.t === 'note' && typeof o.h === 'number') {
      const c = NOTE_COLORS.includes(o.c as NoteColor) ? (o.c as NoteColor) : 'violet';
      out.push({ id: o.id, t: 'note', x: o.x, y: o.y, w: o.w, h: o.h, c, text, fs, z });
    } else if (o.t === 'text') out.push({ id: o.id, t: 'text', x: o.x, y: o.y, w: o.w, text, fs, z });
    else if ((o.t === 'img' || o.t === 'file') && typeof o.h === 'number') {
      const src = safeSrc(o.src);
      if (!src) continue;
      const name = typeof o.name === 'string' ? o.name.slice(0, 200) : '';
      if (o.t === 'img') out.push({ id: o.id, t: 'img', x: o.x, y: o.y, w: o.w, h: o.h, src, name, text: '', fs, z });
      else out.push({ id: o.id, t: 'file', x: o.x, y: o.y, w: o.w, h: o.h, src, name, size: typeof o.size === 'number' ? o.size : 0, text: '', fs, z });
    }
  }
  return out;
}
