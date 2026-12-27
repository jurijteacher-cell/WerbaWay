import { marked } from 'marked';
import { parseBlockIds } from '@/lib/block-ids';

/**
 * Модель редактора лекцій: markdown сторінки ↔ список блоків.
 * Головне правило — нічого не псувати: блок, якого не торкалися, повертається у файл тим самим текстом
 * (`raw` + `tail`), тож правка одного речення змінює у файлі лише його. Перевірка на всіх лекціях —
 * scripts/check_editor_roundtrip.mjs.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any>;
export type Meta = Record<string, string>;

type Base = { id: string; raw?: string; tail?: string };
export type TextBlock = Base & { t: 'text'; md: string };
export type SectionBlock = Base & { t: 'section'; icon: string; num: string; title: string };
export type CalloutBlock = Base & { t: 'callout'; tone: string; icon: string; md: string };
export type ToggleBlock = Base & { t: 'toggle'; summary: string; md: string };
export type ImageBlock = Base & { t: 'image'; src: string; alt: string };
export type VideoBlock = Base & { t: 'video'; url: string; title: string };
/** Вправа. file — JSON у queue-published; block — block_id у ньому (null — вікно показує весь файл) */
export type ExBlock = Base & { t: 'ex'; lesson: string; kind: string; block: string | null; title: string; win: string };
/** Чуже вікно (Quizlet тощо) */
export type EmbedBlock = Base & { t: 'embed'; src: string; title: string };
export type Block = TextBlock | SectionBlock | CalloutBlock | ToggleBlock | ImageBlock | VideoBlock | ExBlock | EmbedBlock;

/** Вікно вправ, як воно стояло у файлі: доки склад не змінився, пишемо його назад дослівно */
type Win = { src: string; title: string; raw: string; tail: string; ids: (string | null)[] };
export type Doc = { meta: Meta; head: string; lead: string; blocks: Block[]; wins: Record<string, Win>; headDirty?: boolean };

export const SITE = 'https://werba-way.vercel.app';
/** Вправи, які складаються з блоків (одна вправа = одна сторінка лекції) */
export const BLOCK_KINDS = ['grammar', 'hw', 'exam'];
export const fileOf = (lesson: string, kind: string) => `${lesson}-${kind === 'mock-exam' ? 'mock' : kind === 'placement' ? 'test' : kind}.json`;

let seq = 0;
export const newId = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Блоки вправи: старі файли мають `levels` замість `blocks` */
export function blocksOf(json: Json | undefined): Json[] {
  const list = json?.blocks ?? json?.levels;
  return Array.isArray(list) ? list : [];
}
export const blockId = (b: Json, i: number): string => b.block_id ?? `g${i + 1}`;

const EMBED_SRC = /^(?:https?:\/\/(?:werba-way\.vercel\.app|(?:www\.)?werbaway\.com))?\/(embed\/([a-z0-9][a-z0-9-]*)\/([a-z-]+)|slides\/([a-z0-9][a-z0-9-]*))(?:\?(.*))?$/;

export function parseEmbed(src: string): { lesson: string; kind: string; ids: string[] | undefined; only: string | null } | null {
  const m = EMBED_SRC.exec(src);
  if (!m) return null;
  const q = new URLSearchParams(m[5] ?? '');
  return { lesson: m[2] ?? m[4], kind: m[3] ?? 'slides', ids: parseBlockIds(q.get('blocks') ?? undefined), only: q.get('only') };
}

const TOKENS = [
  /<aside class="lp-callout"(?: data-tone="([^"]*)")?>\s*<span class="lp-callout-icon"[^>]*>([\s\S]*?)<\/span>\s*<div class="lp-callout-body">([\s\S]*?)<\/div>\s*<\/aside>/,
  /<details class="lp-toggle">\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/,
  /<embed\s+source="([^"]+)"\s*>\s*([\s\S]*?)\s*<\/embed>/,
  /<video\s+source="([^"]+)"\s*>\s*([\s\S]*?)\s*<\/video>/,
  /^##[ \t]+(.+?)[ \t]*$/m,
  /^!\[([^\]\n]*)\]\(([^)\s]+)\)[ \t]*$/m,
];
const ANY = new RegExp(TOKENS.map((r) => `(?:${r.source.replace(/\((?!\?)/g, '(?:')})`).join('|'), 'gm');

const SECTION_RE = /^((?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\uFE0F|\u200D)+)?\s*(?:(\d+)\.\s+)?([\s\S]*)$/u;

/** «📖 1. Czytanie» → { icon, num, title } */
export function splitHeading(s: string) {
  const m = s.match(SECTION_RE);
  return { icon: m?.[1] ?? '', num: m?.[2] ?? '', title: (m?.[3] ?? s).trim() };
}

function parseToken(raw: string): Block | null {
  let m: RegExpMatchArray | null;
  const base = { id: newId(), raw };
  if ((m = raw.match(TOKENS[0])) && m[0] === raw) return { ...base, t: 'callout', tone: m[1] ?? 'gray', icon: m[2], md: m[3].trim() };
  if ((m = raw.match(TOKENS[1])) && m[0] === raw) return { ...base, t: 'toggle', summary: m[1], md: m[2].trim() };
  if ((m = raw.match(TOKENS[2])) && m[0] === raw) return { ...base, t: 'embed', src: m[1], title: m[2] };
  if ((m = raw.match(TOKENS[3])) && m[0] === raw) return { ...base, t: 'video', url: m[1], title: m[2] };
  if ((m = raw.match(/^!\[([^\]\n]*)\]\(([^)\s]+)\)[ \t]*$/))) return { ...base, t: 'image', alt: m[1], src: m[2] };
  if ((m = raw.match(/^##[ \t]+(.+?)[ \t]*$/))) return { ...base, t: 'section', ...splitHeading(m[1]) };
  return null;
}

export function splitFrontmatter(raw: string): { head: string; meta: Meta; body: string } {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { head: '', meta: {}, body: raw };
  const meta: Meta = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { head: m[0], meta, body: raw.slice(m[0].length) };
}

/** Порожні рядки й «---» після блока — його «хвіст»: у редакторі їх не видно, у файлі вони лишаються */
const TAIL_RE = /(?:\s*\n---[ \t]*(?=\n|$))*\s*$/;
const LEAD_RE = /^(?:\s*(?:^---[ \t]*$)?\s*)*/m;

export function parseDoc(raw: string, files: Record<string, Json>): Doc {
  const { head, meta, body } = splitFrontmatter(raw);
  const blocks: Block[] = [];
  const wins: Doc['wins'] = {};
  let lead = '';

  const text = (s: string) => {
    if (!s) return;
    const lm = s.match(LEAD_RE)?.[0] ?? '';
    // пробіли й «---» на початку належать попередньому блокові
    const prev = blocks[blocks.length - 1];
    if (prev) prev.tail = (prev.tail ?? '') + lm;
    else lead += lm;
    const rest = s.slice(lm.length);
    if (!rest) return;
    const tail = rest.match(TAIL_RE)?.[0] ?? '';
    const core = rest.slice(0, rest.length - tail.length);
    blocks.push({ id: newId(), t: 'text', md: core, raw: core, tail });
  };

  let last = 0;
  ANY.lastIndex = 0;
  for (let m = ANY.exec(body); m; m = ANY.exec(body)) {
    text(body.slice(last, m.index));
    last = m.index + m[0].length;
    const b = parseToken(m[0]);
    if (!b) {
      text(m[0]);
      continue;
    }
    blocks.push(b);
  }
  text(body.slice(last));

  // вікна вправ → по одній вправі
  const out: Block[] = [];
  for (const b of blocks) {
    const e = b.t === 'embed' ? parseEmbed(b.src) : null;
    if (b.t !== 'embed' || !e) {
      out.push(b);
      continue;
    }
    const win = b.id;
    let ids: (string | null)[] = [null];
    if (BLOCK_KINDS.includes(e.kind)) {
      const all = blocksOf(files[fileOf(e.lesson, e.kind)]).map(blockId);
      const want = e.only ? [e.only] : e.ids;
      const shown = want ? all.filter((x) => want.includes(x)) : all;
      if (shown.length) ids = shown;
    }
    wins[win] = { src: b.src, title: b.title, raw: b.raw ?? '', tail: b.tail ?? '', ids };
    for (const id of ids) out.push({ id: newId(), t: 'ex', lesson: e.lesson, kind: e.kind, block: id, title: b.title, win });
  }
  return { meta, head, lead, blocks: out, wins };
}

const oneLine = (s: string) => s.replace(/\s*\n+\s*/g, ' ').trim();
const attr = (s: string) => s.replace(/"/g, '%22').replace(/\s/g, '%20');

/** Блок → markdown (лише для змінених і нових) */
export function blockMd(b: Exclude<Block, ExBlock>): string {
  switch (b.t) {
    case 'text':
      return b.md.trim();
    case 'section':
      return `## ${[b.icon, b.num ? `${b.num}. ${oneLine(b.title)}` : oneLine(b.title)].filter(Boolean).join(' ')}`;
    case 'callout':
      return `<aside class="lp-callout" data-tone="${b.tone}"><span class="lp-callout-icon" aria-hidden="true">${b.icon}</span><div class="lp-callout-body">\n\n${b.md.trim()}\n\n</div></aside>`;
    case 'toggle':
      return `<details class="lp-toggle"><summary>${oneLine(b.summary)}</summary>\n\n${b.md.trim()}\n\n</details>`;
    case 'image':
      return `![${oneLine(b.alt).replace(/[[\]]/g, '')}](${b.src.replace(/\s/g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29')})`;
    case 'video':
      return `<video source="${attr(b.url)}">${oneLine(b.title)}</video>`;
    case 'embed':
      return `<embed source="${attr(b.src)}">\n${oneLine(b.title)}\n</embed>`;
  }
}

export const embedSrc = (lesson: string, kind: string, ids?: string[] | null) =>
  kind === 'slides' && !ids ? `${SITE}/slides/${lesson}` : `${SITE}/embed/${lesson}/${kind}${ids?.length ? `?blocks=${ids.join(',')}` : ''}`;

export function serializeMeta(meta: Meta): string {
  const lines = Object.entries(meta)
    .filter(([, v]) => v != null && String(v).trim() !== '')
    .map(([k, v]) => `${k}: ${oneLine(String(v))}`);
  return `---\n${lines.join('\n')}\n---\n`;
}

/** Після зміненого блока лишаємо його «---», інакше — просто порожній рядок */
const tailOf = (tail?: string) => (tail && /\n---/.test(tail) ? tail.replace(/^\s*/, '\n\n') : tail && /^\n\n/.test(tail) ? tail : '\n\n');

export function serializeDoc(doc: Doc, files: Record<string, Json>): string {
  let out = (doc.headDirty ? serializeMeta(doc.meta) : doc.head) + doc.lead;
  const put = (md: string, tail: string) => {
    if (out && !/\n\s*\n$/.test(out) && !out.endsWith('---\n')) out = `${out.replace(/\s*$/, '')}\n\n`;
    out += md + tail;
  };
  const bs = doc.blocks;
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    if (b.t !== 'ex') {
      if (b.raw != null) out += b.raw + (b.tail ?? '');
      else {
        const md = blockMd(b);
        if (md) put(md, tailOf(b.tail));
        else if (b.tail && /\n---/.test(b.tail)) out += b.tail;
      }
      // наступний блок має починатися з нового рядка навіть тоді, коли його вставили в суцільний текст
      if (i + 1 < bs.length && !out.endsWith('\n')) out += '\n\n';
      continue;
    }
    // сусідні вправи одного вікна
    let j = i;
    const run: ExBlock[] = [];
    while (j < bs.length && bs[j].t === 'ex' && (bs[j] as ExBlock).win === b.win) run.push(bs[j++] as ExBlock);
    i = j - 1;
    const w = doc.wins[b.win];
    const ids = run.map((x) => x.block);
    const all = blocksOf(files[fileOf(b.lesson, b.kind)]).map(blockId);
    const wholeStill = !w || !BLOCK_KINDS.includes(b.kind) || parseEmbed(w.src)?.ids || parseEmbed(w.src)?.only || all.length === ids.length;
    if (w && wholeStill && w.ids.join() === ids.join()) {
      out += w.raw + w.tail;
    } else {
      const order = ids.map((x) => all.indexOf(x ?? ''));
      const asc = order.every((x, k) => k === 0 || x > order[k - 1]);
      // вікно показує вправи в порядку файлу; інший порядок — окремі вікна
      const groups = asc ? [run] : run.map((x) => [x]);
      groups.forEach((g, k) => {
        const list = g.map((x) => x.block).filter((x): x is string => x != null);
        const t = g[0].title || w?.title || 'Ćwiczenie';
        const tail = k === groups.length - 1 ? tailOf(w?.tail) : '\n\n';
        put(`<embed source="${embedSrc(b.lesson, b.kind, list)}">\n${oneLine(t)}\n</embed>`, tail);
      });
    }
    if (i + 1 < bs.length && !out.endsWith('\n')) out += '\n\n';
  }
  return `${out.replace(/\s*$/, '')}\n`;
}

/** Номери розділів підряд, якщо розділ узагалі нумерований. Незмінені лишаються дослівно. */
export function renumber(blocks: Block[]): Block[] {
  let n = 0;
  return blocks.map((b) => {
    if (b.t !== 'section' || !b.num) return b;
    n++;
    return b.num === String(n) ? b : { ...b, num: String(n), raw: undefined };
  });
}

export const HOMEWORK_RE = /praca\s+domowa|zadani[ea]\s+domow|домашн|homework/i;

/** Чи стоїть позиція в домашці (вправи звідти йдуть у файл -hw) */
export function inHomework(blocks: Block[], index: number): boolean {
  for (let i = Math.min(index, blocks.length) - 1; i >= 0; i--) {
    const b = blocks[i];
    if (b.t === 'section') return HOMEWORK_RE.test(b.title);
  }
  return false;
}

/* ── markdown → верхні вузли для полів з текстом ── */

/** Текст блока → абзаци, списки, таблиці з їхнім дослівним markdown */
export function textTokens(md: string): { html: string; raw: string }[] {
  const out: { html: string; raw: string }[] = [];
  const tokens = marked.lexer(md, { gfm: true });
  for (const tk of tokens) {
    if (tk.type === 'space') {
      if (out.length) out[out.length - 1].raw += tk.raw;
      continue;
    }
    const list = Object.assign([tk], { links: tokens.links });
    out.push({ html: (marked.parser(list as never, { gfm: true }) as string).trim(), raw: tk.raw });
  }
  return out;
}

export const toHtml = (md: string) => (md ? (marked.parse(md, { gfm: true }) as string) : '');
export const inlineHtml = (md: string) => (md ? (marked.parseInline(md, { gfm: true }) as string) : '');

export function slugify(s: string): string {
  const map: Record<string, string> = { ł: 'l', а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ю: 'iu', я: 'ia', ь: '', ъ: '', ы: 'y', э: 'e', ё: 'e' };
  return s
    .toLowerCase()
    .replace(/[\u0400-\u04ffł]/g, (c) => map[c] ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
}
