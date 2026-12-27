import { blankBlock, blankFile, freeId, type ExType } from '@/lib/editor/exercises';
import { BLOCK_KINDS, blockId, blocksOf, fileOf, inHomework, newId, parseDoc, renumber, serializeDoc, type Block, type Doc, type ExBlock, type Json, type Meta } from '@/lib/editor/model';

/** Стан редактора: сторінка, файли вправ і які з них змінено */
export type State = { doc: Doc; files: Record<string, Json>; touched: string[] };

export const PAGE_PATH = (slug: string) => `src/content/pages/${slug}.md`;
export const EX_PATH = (name: string) => `src/content/queue-published/${name}`;

export const openState = (page: string, files: Record<string, Json>, touched: string[]): State => ({ doc: parseDoc(page, files), files, touched });

export function toFiles(slug: string, s: State): Record<string, string> {
  const out: Record<string, string> = { [PAGE_PATH(slug)]: serializeDoc(s.doc, s.files) };
  for (const n of s.touched) if (s.files[n]) out[EX_PATH(n)] = JSON.stringify(s.files[n]);
  return out;
}

const withBlocks = (s: State, blocks: Block[]): State => ({ ...s, doc: { ...s.doc, blocks } });
export const touch = (s: State, name: string, json: Json): State => ({ ...s, files: { ...s.files, [name]: json }, touched: s.touched.includes(name) ? s.touched : [...s.touched, name] });

/** Змінений блок губить raw: у файл піде новий запис. Розділи після зміни складу нумеруємо підряд. */
export const setBlock = (s: State, id: string, patch: Partial<Block>): State =>
  withBlocks(s, s.doc.blocks.map((b) => (b.id === id ? ({ ...b, ...patch, raw: undefined } as Block) : b)));

export const setMeta = (s: State, patch: Meta): State => ({ ...s, doc: { ...s.doc, meta: { ...s.doc.meta, ...patch }, headDirty: true } });

/** Блок із вмістом: розділ — разом з усім до наступного розділу */
export function span(blocks: Block[], i: number): number {
  if (blocks[i]?.t !== 'section') return 1;
  let n = 1;
  while (i + n < blocks.length && blocks[i + n].t !== 'section') n++;
  return n;
}

export function moveBlock(s: State, id: string, to: number): State {
  const bs = [...s.doc.blocks];
  const i = bs.findIndex((b) => b.id === id);
  if (i < 0) return s;
  const n = span(bs, i);
  if (to >= i && to <= i + n) return s;
  const part = bs.splice(i, n);
  bs.splice(to > i ? to - n : to, 0, ...part);
  // вікно з кількох вправ, яке розрізали чи перемішали: кожна група — своє вікно
  return withBlocks(s, renumber(splitWins(bs)));
}

function splitWins(bs: Block[]): Block[] {
  const seen = new Set<string>();
  let prev = '';
  let cur = '';
  return bs.map((b) => {
    if (b.t !== 'ex') {
      prev = '';
      return b;
    }
    if (b.win !== prev) {
      prev = b.win;
      cur = seen.has(b.win) ? newId() : b.win;
      seen.add(b.win);
    }
    return cur === b.win ? b : { ...b, win: cur };
  });
}

/** Крок угору / вниз. Розділ перестрибує сусідній розділ, інше — сусідній блок. */
export function stepTarget(bs: Block[], i: number, dir: -1 | 1): number | null {
  if (bs[i].t !== 'section') return dir < 0 ? (i > 0 ? i - 1 : null) : i < bs.length - 1 ? i + 2 : null;
  if (dir < 0) {
    for (let k = i - 1; k >= 0; k--) if (bs[k].t === 'section') return k;
    return null;
  }
  const next = i + span(bs, i);
  return next < bs.length ? next + span(bs, next) : null;
}

export const removeBlock = (s: State, id: string, whole = false): State => {
  const bs = [...s.doc.blocks];
  const i = bs.findIndex((b) => b.id === id);
  if (i < 0) return s;
  bs.splice(i, whole ? span(bs, i) : 1);
  return withBlocks(s, renumber(splitWins(bs)));
};

export type Insert = 'text' | 'section' | 'callout' | 'toggle' | 'table' | 'write-task' | 'vocab' | 'comm-tasks' | 'pictures' | { ex: Exclude<ExType, 'other'> } | { image: { src: string; alt: string } } | { video: { url: string; title: string } };

const TABLE = '|  |  |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |';

function addTo(s: State, name: string, lesson: string, kind: string, make: (used: string[]) => Json): { s: State; id: string; block: Json } {
  const json = s.files[name] ?? blankFile(lesson, kind, s.doc.meta.title ?? '');
  const key = Array.isArray(json.blocks) || !Array.isArray(json.levels) ? 'blocks' : 'levels';
  const list = blocksOf(json);
  const b = make(list.map(blockId));
  const old = json.levels && key === 'levels' ? { level: list.length + 1, name: b.title, task_type: b.exercise_type, ...b } : b;
  return { s: touch(s, name, { ...json, [key]: [...list, old] }), id: b.block_id, block: b };
}

/** Новий блок у позиції at. Повертає стан і id блока, щоб відкрити його. */
export function insertBlock(s: State, slug: string, at: number, what: Insert): { s: State; id: string } {
  const id = newId();
  let next = s;
  let b: Block;
  if (typeof what === 'object' && 'ex' in what) {
    const kind = inHomework(s.doc.blocks, at) ? 'hw' : 'grammar';
    const r = addTo(s, fileOf(slug, kind), slug, kind, (used) => blankBlock(what.ex, freeId(used, kind === 'hw' ? 'h' : 'g')));
    next = r.s;
    b = { id, t: 'ex', lesson: slug, kind, block: r.id, title: r.block.title, win: newId() };
  } else if (typeof what === 'object' && 'image' in what) b = { id, t: 'image', ...what.image };
  else if (typeof what === 'object' && 'video' in what) b = { id, t: 'video', ...what.video };
  else if (what === 'vocab' || what === 'comm-tasks' || what === 'pictures') {
    const name = fileOf(slug, what);
    if (!s.files[name]) next = touch(s, name, blankFile(slug, what, ''));
    b = { id, t: 'ex', lesson: slug, kind: what, block: null, title: String(next.files[name].title ?? ''), win: newId() };
  } else if (what === 'section') {
    const numbered = s.doc.blocks.some((x) => x.t === 'section' && x.num) || !s.doc.blocks.some((x) => x.t === 'section');
    b = { id, t: 'section', icon: '📌', num: numbered ? '0' : '', title: '' };
  } else if (what === 'callout') b = { id, t: 'callout', tone: 'yellow', icon: '💡', md: '' };
  else if (what === 'toggle') b = { id, t: 'toggle', summary: '', md: '' };
  else b = { id, t: 'text', md: what === 'table' ? TABLE : what === 'write-task' ? '✍️ Napisz 5 zdań.' : '' };
  const bs = [...next.doc.blocks];
  // «---» стоїть перед розділом: новий останній блок розділу забирає його собі
  const prev = bs[at - 1];
  if (prev?.tail && /\n---/.test(prev.tail) && b.t !== 'section') {
    b = { ...b, tail: prev.tail };
    bs[at - 1] = { ...prev, tail: '\n\n' };
  }
  bs.splice(at, 0, b);
  return { s: withBlocks(next, renumber(splitWins(bs))), id };
}

/** Текст розрізано на місці курсора: вставка стає між половинами */
export function splitText(s: State, id: string, before: string, after: string): { s: State; at: number } {
  const i = s.doc.blocks.findIndex((b) => b.id === id);
  const b = s.doc.blocks[i];
  if (!b || b.t !== 'text' || !after) return { s, at: i + 1 };
  const bs = [...s.doc.blocks];
  bs.splice(i, 1, { id: newId(), t: 'text', md: before }, { id: newId(), t: 'text', md: after, tail: b.tail });
  return { s: withBlocks(s, bs), at: i + 1 };
}

export function copyBlock(s: State, slug: string, id: string): { s: State; id: string } {
  const i = s.doc.blocks.findIndex((b) => b.id === id);
  const b = s.doc.blocks[i];
  const nid = newId();
  let next = s;
  let copy: Block = { ...b, id: nid, raw: undefined, tail: undefined };
  if (b.t === 'ex') {
    const src = exJson(s, b);
    const kind = b.kind === 'hw' ? 'hw' : b.kind;
    // копія чужої вправи — у файл цієї лекції
    const r = addTo(s, fileOf(slug, kind), slug, kind, (used) => {
      const bid = freeId(used, kind === 'hw' ? 'h' : kind === 'exam' ? 'e' : 'g');
      const ids = new Map<string, string>();
      const items = (src?.items ?? []).map((x: Json, k: number) => {
        ids.set(String(x.id), `${bid}-${k + 1}`);
        return { ...x, id: `${bid}-${k + 1}` };
      });
      const text = typeof src?.text === 'string' ? { text: src.text.replace(/\{([^{}]+)\}/g, (m: string, x: string) => (ids.has(x) ? `{${ids.get(x)}}` : m)) } : {};
      return { ...structuredClone(src ?? {}), ...text, block_id: bid, ...(src?.items ? { items } : {}) };
    });
    next = r.s;
    copy = { ...b, id: nid, lesson: slug, kind, block: r.id, win: newId(), raw: undefined, tail: undefined };
  }
  const bs = [...next.doc.blocks];
  bs.splice(i + 1, 0, copy);
  return { s: withBlocks(next, renumber(splitWins(bs))), id: nid };
}

/** JSON вправи блока: окрема вправа або весь файл */
export function exJson(s: State, b: ExBlock): Json | null {
  const f = s.files[fileOf(b.lesson, b.kind)];
  if (!f) return null;
  if (b.block == null) return f;
  return blocksOf(f).find((x, i) => blockId(x, i) === b.block) ?? null;
}

export function setExJson(s: State, b: ExBlock, json: Json): State {
  const name = fileOf(b.lesson, b.kind);
  const f = s.files[name];
  if (!f) return s;
  if (b.block == null) return touch(s, name, json);
  const key = Array.isArray(f.blocks) ? 'blocks' : 'levels';
  return touch(s, name, { ...f, [key]: blocksOf(f).map((x, i) => (blockId(x, i) === b.block ? json : x)) });
}

/** Чи можна скопіювати: вправа-блок, а не цілий файл */
export const canCopy = (b: Block) => b.t !== 'ex' || (b.block != null && BLOCK_KINDS.includes(b.kind));
