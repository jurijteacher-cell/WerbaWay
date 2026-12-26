import { existsSync, readdirSync, readFileSync } from 'fs';
import { stripExNum } from '@/lib/exnum';
import path from 'path';
import { Marked } from 'marked';
import { applyMarkdown } from '@/i18n/segment.mjs';
import { DEFAULT_LOCALE, type Locale } from '@/i18n/config';
import { applyUkMap } from '@/i18n/explicit';
import { isWriteTask, leadWriteTask, plainText } from '@/lib/write-task';
import { splitHomeworkHtml } from '@/lib/pages/homework';
import { exerciseBlocks } from '@/lib/pages/exercise-blocks';

/**
 * Сторінки-лекції, перенесені з Notion: src/content/pages/<slug>.md
 * (Notion-markdown із <embed>/<video> + YAML-шапка). Контент лежить у репо й довіряється
 * (HTML не санітизується) — не підставляти сюди текст від учнів.
 */

export type PageMeta = {
  slug: string;
  title: string;
  icon?: string;
  level?: string;
  /** рівень, за яким AI оцінює письмо в ДЗ (лише telc-уроки; напр. A2 на початку курсу `pl-telc-mow`) */
  writingLevel?: string;
  number?: number;
  module?: string;
  /** людська назва курсу (як у Notion) */
  moduleTitle?: string;
  cover?: string;
  notion?: string;
  /** сторінка викладача: slug учнівської лекції, до якої вона належить */
  teacherOf?: string;
  /** особиста лекція (`personal: true`): немає в категоріях «Курсу», учень з доступом бачить її в «Для тебе» */
  personal?: boolean;
};

export type EmbedKind =
  | 'exam'
  | 'comm-tasks'
  | 'slides'
  | 'grammar'
  | 'grammar-board'
  | 'hw'
  | 'vocab'
  | 'notes'
  | 'pictures'
  | 'mock-exam'
  | 'placement'
  | 'alfabet'
  | 'sluchaj-wybierz'
  | 'czytaj-glosno'
  | 'liczby'
  | 'dialogi'
  | 'czytanie'
  | 'karty'
  | 'quizlet'
  | 'other';

export type PageBlock =
  | { k: 'html'; html: string }
  | { k: 'embed'; src: string; title: string; kind: EmbedKind }
  | { k: 'video'; id: string; title: string };

export type PageSection = {
  id: string;
  label: string;
  /** homework = «Praca domowa» (окрема сторінка /hw); lecture = решта */
  kind: 'lecture' | 'homework';
  blocks: PageBlock[];
};

export type ParsedPage = {
  meta: PageMeta;
  /** «Po tej lekcji potrafisz» — усе до першого ---, показується окремою карткою */
  goal: string | null;
  sections: PageSection[];
  /** змістом лекції є лише lecture-секції */
  toc: { id: string; label: string; num: string | null }[];
  hasHomework: boolean;
};

/** Крок заняття в класі: або текст розділу, або одна вправа */
export type ClassStep = {
  key: string;
  section: string;
  label: string;
  kind: 'goal' | 'text' | EmbedKind | 'video';
  /** шлях сайту, який вантажиться в iframe класу (без ?class=1) */
  url: string;
};

const HOMEWORK_RE = /praca\s+domowa|zadani[ea]\s+domow|домашн|homework/i;

/** «1. Czytanie», «📖 1. Czytanie» → { num: '1', title: '📖 Czytanie' } */
export function splitNumbered(label: string): { num: string | null; title: string } {
  const m = label.match(/^((?:\p{Extended_Pictographic}|\uFE0F|\u200D)+\s*)?(\d+)\.\s+([\s\S]+)$/u);
  if (!m) return { num: null, title: label };
  return { num: m[2], title: `${m[1] ? m[1].trim() + ' ' : ''}${m[3]}` };
}

const DIR = path.join(process.cwd(), 'src/content/pages');
const TEACHER_DIR = path.join(process.cwd(), 'src/content/teacher-pages');
const I18N_DIR = path.join(process.cwd(), 'src/content/i18n/pages');
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Переклади пояснень лежать окремо від лекції: { ключ: "переклад" }, де ключ
 * рахується з тексту джерела. Польське тіло лекції одне на всі мови — правка в ньому
 * не вимагає перекладати лекцію заново, а неперекладена глоса просто лишається
 * мовою джерела.
 */
const i18nCache = new Map<string, Record<string, string> | null>();

function pageTranslations(slug: string, locale: Locale): Record<string, string> | null {
  // uk — мова за замовчуванням: карта `.uk.json` є лише в лекцій, написаних російською (pl-gram-ru, -ru, telc);
  // для решти файлу немає, і текст лишається як у джерелі.
  const cacheKey = `${slug}:${locale}`;
  if (i18nCache.has(cacheKey)) return i18nCache.get(cacheKey) ?? null;
  const file = path.join(I18N_DIR, `${slug}.${locale}.json`);
  let map: Record<string, string> | null = null;
  if (existsSync(file)) {
    try {
      map = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>;
    } catch {
      map = null;
    }
  }
  i18nCache.set(cacheKey, map);
  return map;
}

/** Текст лекції мовою пояснень: польський матеріал не змінюється ніколи. */
function localized(slug: string, raw: string, locale: Locale): string {
  if (!applyUkMap(locale, slug)) return raw;
  const map = pageTranslations(slug, locale);
  return map ? applyMarkdown(raw, map) : raw;
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseFrontmatter(raw: string): { data: Record<string, string>; body: string } {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { data: {}, body: raw };
  const data: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) data[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { data, body: raw.slice(m[0].length) };
}

function embedKind(src: string): EmbedKind {
  if (src.includes('quizlet.com')) return 'quizlet';
  const m = src.match(/\/embed\/[^/]+\/([a-z-]+)/) || src.match(/\/slides\//);
  if (src.includes('/slides/')) return 'slides';
  const k = m?.[1];
  const known: EmbedKind[] = ['slides', 'exam', 'comm-tasks', 'grammar', 'grammar-board', 'hw', 'vocab', 'notes', 'pictures', 'mock-exam', 'placement', 'alfabet', 'sluchaj-wybierz', 'czytaj-glosno', 'liczby', 'dialogi', 'czytanie', 'karty'];
  return known.includes(k as EmbedKind) ? (k as EmbedKind) : 'other';
}

/** Наші вправи лежать на цьому ж сайті: https://werba-way.vercel.app/embed/… → /embed/… */
function localize(src: string): string {
  return src.replace(/^https?:\/\/(werba-way\.vercel\.app|(www\.)?werbaway\.com)(?=\/)/, '');
}

function youtubeId(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{11})/);
  return m ? m[1] : null;
}

const marked = new Marked({ gfm: true });
marked.use({
  renderer: {
    heading(text: string, depth: number) {
      const plain = text.replace(/<[^>]+>/g, '');
      // «1. Czytanie» — розділи лекції йдуть по черзі: номер виноситься в кружечок
      const sp = depth === 2 ? splitNumbered(text) : { num: null, title: text };
      const inner = sp.num ? `<span class="lp-num" aria-hidden="true">${sp.num}</span><span>${sp.title}</span>` : text;
      return `<h${depth} id="${slugify(plain)}">${inner}</h${depth}>\n`;
    },
    image(href: string, _title: string | null, text: string) {
      const alt = (text ?? '').replace(/"/g, '&quot;');
      return `<img class="lp-img" src="${href}" alt="${alt}" loading="lazy" />`;
    },
    link(href: string, _title: string | null | undefined, text: string) {
      const ext = /^https?:\/\//.test(href);
      return `<a href="${href}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${text}</a>`;
    },
  },
});

/**
 * Старі номери в назвах («49 · Szukam pracy», «29a · Na targu», «R1 · Powtórka…») — з карт курсів,
 * де нумерація наскрізна A0→B2 і з вставками 53a/80b. На сайті номер уроку рахується окремо
 * (`numberCourses`), тож префікс із назви прибираємо; так само «PL-A0 · Lesson 03 — ».
 * «Lekcja 03 · …» (номер уроку підручника) лишається.
 */
export function stripTitleNumber(title: string): string {
  const t = title.match(/^TEACHER\s*·\s*/);
  if (t) return t[0] + stripTitleNumber(title.slice(t[0].length));
  return title
    .replace(/^(?:\d{1,3}[a-z]?|R\d{1,2})\s*·\s*/, '')
    .replace(/^[A-Z]{2}-A\d\s*·\s*(?:Trial|Lesson)(?:\s+\d+)?\s*—\s*/, '');
}

/**
 * Номер уроку на сайті = місце лекції в її курсі: 1, 2, 3… окремо в кожному курсі (Юра, 09.12.2026).
 * `number` у шапці файлу лишається лише ключем сортування (там бувають 47–88, 53.5, 80.7).
 * Копія лекції з глосами російською (`…-ru`, той самий курс) отримує номер оригіналу.
 * Лекції без `number` номера не мають. Порядок масиву не змінюється.
 */
export function numberCourses<T extends PageMeta>(pages: T[]): T[] {
  const byModule = new Map<string, T[]>();
  for (const p of pages) {
    if (p.number == null) continue;
    const k = p.module ?? '';
    byModule.set(k, [...(byModule.get(k) ?? []), p]);
  }
  const ord = new Map<string, number>();
  for (const list of byModule.values()) {
    const slugs = new Set(list.map((p) => p.slug));
    const sorted = [...list].sort((a, b) => (a.number ?? 0) - (b.number ?? 0) || a.slug.localeCompare(b.slug));
    let n = 0;
    for (const p of sorted) {
      if (p.slug.endsWith('-ru') && slugs.has(p.slug.slice(0, -3))) continue;
      ord.set(p.slug, ++n);
    }
    for (const p of sorted) {
      if (!ord.has(p.slug)) ord.set(p.slug, ord.get(p.slug.slice(0, -3)) ?? ++n);
    }
  }
  return pages.map((p) => (ord.has(p.slug) ? { ...p, number: ord.get(p.slug) } : p));
}

/** `goal` — чи є зачин карткою цілей; для перекладу береться з оригіналу, щоб сторінки не розходилися */
function metaFromData(slug: string, data: Record<string, string>): PageMeta {
  return {
    slug,
    title: stripTitleNumber(data.title || slug),
    icon: data.icon,
    level: data.level,
    writingLevel: data.writing_level,
    number: data.number ? Number(data.number) : undefined,
    module: data.module,
    moduleTitle: data.moduleTitle,
    cover: data.cover,
    notion: data.notion,
    teacherOf: data.teacherOf,
    personal: data.personal === 'true' || undefined,
  };
}

export function parsePage(slug: string, raw: string, opts: { goal?: boolean } = {}): ParsedPage {
  const { data, body } = parseFrontmatter(raw);
  const meta = metaFromData(slug, data);

  // «Po tej lekcji potrafisz» — все до першого ---
  let goal: string | null = null;
  let rest = body.trimStart();
  const hr = rest.search(/^---\s*$/m);
  if (hr > 0 && (opts.goal ?? /potrafisz/i.test(rest.slice(0, hr)))) {
    goal = marked.parse(rest.slice(0, hr)) as string;
    rest = rest.slice(hr).replace(/^---\s*\n/, '');
  }

  // секції за заголовками «## …»
  const parts = rest.split(/^(?=##\s)/m).filter((x) => x.trim());
  const sections: PageSection[] = parts.map((part) => {
    const h = part.match(/^##\s+(.+?)\s*$/m);
    const label = h ? h[1].replace(/<[^>]+>/g, '') : '';
    return {
      id: slugify(label) || 'intro',
      label,
      kind: HOMEWORK_RE.test(label) ? 'homework' : 'lecture',
      blocks: parseBlocks(part),
    };
  });

  const toc = sections
    .filter((x) => x.kind === 'lecture' && x.label)
    .map((x) => {
      const sp = splitNumbered(x.label);
      return { id: x.id, label: stripEmoji(sp.title), num: sp.num };
    });
  // id розділу — основа ключа кроку (?step=розділ~n). Заголовки кирилицею дають порожній slug → «intro»,
  // і кілька розділів отримували той самий id: клас відкривав не ту сторінку. Перший лишається як був.
  const used = new Map<string, number>();
  for (const sec of sections) {
    const n = (used.get(sec.id) ?? 0) + 1;
    used.set(sec.id, n);
    if (n > 1) sec.id = `${sec.id}-${n}`;
  }
  return { meta, goal, sections, toc, hasHomework: sections.some((x) => x.kind === 'homework') };
}

function parseBlocks(md: string): PageBlock[] {
  const blocks: PageBlock[] = [];
  const re = /<embed\s+source="([^"]+)"\s*>\s*([\s\S]*?)\s*<\/embed>|<video\s+source="([^"]+)"\s*>\s*([\s\S]*?)\s*<\/video>/g;
  let last = 0;
  let m: RegExpExecArray | null;
  const pushMd = (x: string) => {
    // «---» між розділами — це лише роздільник: на сторінці його малює CSS
    const t = x.replace(/^\s*---\s*$/gm, '');
    if (t.trim()) blocks.push({ k: 'html', html: marked.parse(t) as string });
  };
  while ((m = re.exec(md))) {
    pushMd(md.slice(last, m.index));
    if (m[1]) blocks.push({ k: 'embed', src: localize(m[1]), title: m[2], kind: embedKind(m[1]) });
    else {
      const id = youtubeId(m[3]);
      if (id) blocks.push({ k: 'video', id, title: m[4] });
    }
    last = m.index + m[0].length;
  }
  pushMd(md.slice(last));
  return blocks;
}

/**
 * Сторінка «блокнота». Лекція гортається сторінками: вступний текст розділу + вправа = одна сторінка,
 * текст без вправи — окрема сторінка. Ці самі сторінки — кроки заняття в класі.
 */
export type BookPage = {
  key: string;
  /** назва розділу без номера */
  section: string;
  /** номер розділу («1»…), null для Słowniczek / Źródła / цілей */
  num: string | null;
  /** підпис у навігації: «Текст» або назва вправи */
  label: string;
  kind: 'goal' | 'text' | EmbedKind | 'video';
  /** що відкривати в iframe класу: текст — /learn/…?step=, вправа — сам embed (так його видно викладачеві) */
  url: string;
  blocks: PageBlock[];
  /** ключ сторінки, з якої цю виділено («одна вправа = одна сторінка», 26.12.2026): старе «Пройдено» й чернетки письма */
  from?: string;
  /** текст перед вправою, винесений на окрему сторінку */
  lead?: boolean;
  /** домашка: id розділу і скільки письмових завдань уже було в розділі до цієї сторінки (ключі відповідей) */
  hw?: { secId: string; written: number };
};

/** Коли сторінки поділили: «Пройдено» до цієї миті на старій спільній сторінці діє на всі її частини */
const SPLIT_AT = Date.parse('2026-12-26T12:10:00Z');

/** Ключі сторінок, які учень позначив «Пройдено», з урахуванням поділу старих сторінок → час */
export function donePages(pages: BookPage[], rows: { page_key: string; done_at: string }[]): Map<string, string> {
  const at = new Map(rows.map((r) => [r.page_key, r.done_at]));
  for (const p of pages) {
    const old = p.from ? at.get(p.from) : undefined;
    if (!at.has(p.key) && old && Date.parse(old) < SPLIT_AT) at.set(p.key, old);
  }
  return at;
}

const isLocalEmbed = (b: PageBlock) => b.k === 'embed' && !/^https?:/.test(b.src);
const hasContent = (bs: PageBlock[]) =>
  bs.some((b) => b.k !== 'html' || b.html.replace(/<[^>]+>/g, '').trim().length > 0);

/** Скільки тексту перед вправою робить його окремою сторінкою (менше — це підпис до вправи) */
const LEAD_MIN_CHARS = 200;
const RICH_RE = /<(img|table|ul|ol|a|details)\b/i;
/** правило, пастка, цікавинка, приклад із перекладом — це зміст уроку, його не прибираємо */
const CONTENT_RE = /[💡📌⚠✓✗→]|Ciekawostka|Пастка|Na koniec:|\.\)/u;
/** пояснення «як робити» перед тренажером, картками чи розмовою бувають довшими, але це той самий підпис */
const CAPTION_KINDS: EmbedKind[] = ['vocab', 'comm-tasks', 'pictures', 'dialogi', 'czytaj-glosno', 'sluchaj-wybierz', 'liczby', 'czytanie', 'karty', 'alfabet'];
const CAPTION_MAX = 420;
/** корисні фрази до розмови («Przydatne zwroty», «Warto użyć») — це матеріал, а не пояснення, як робити вправу */
const PHRASES_RE = /zwroty|warto użyć|phrases|używaj|🧰|💬/iu;

/**
 * Текст над вправою без «фонового шуму» (Юра, 26.12.2026): підписи «✍️ Ćwiczenie 1 — połącz…»,
 * «20 słów w trzech grupach. Odwróć kartę…» і заголовки, що лишились без тексту, прибираємо —
 * назва вправи є в списку сторінок збоку.
 */
function trimLead(blocks: PageBlock[], kind: EmbedKind): PageBlock[] {
  const max = CAPTION_KINDS.includes(kind) ? CAPTION_MAX : LEAD_MIN_CHARS;
  const out = blocks.map((b) => (b.k === 'html' ? { ...b } : b));
  const last = out[out.length - 1];
  if (last?.k === 'html') {
    for (;;) {
      const m = last.html.match(/<(p|h[3-6])\b[^>]*>(?:(?!<\/\1>)[\s\S])*<\/\1>\s*$/i);
      if (!m || m.index == null) break;
      const text = plainText(m[0]);
      const heading = /^h/i.test(m[1]);
      const caption = /^(?:✍️?|👇|🗂️?|⚡|🎓)/u.test(text) && text.length < LEAD_MIN_CHARS && !CONTENT_RE.test(text);
      if (!(heading || caption) || /<(img|a|br)\b/i.test(m[0]) || leadWriteTask(m[0])) break;
      last.html = last.html.slice(0, m.index);
    }
  }
  const kept = out.filter((b) => b.k !== 'html' || b.html.trim());
  if (kept.some((b) => b.k !== 'html')) return kept;
  const html = kept.map((b) => (b.k === 'html' ? b.html : '')).join('');
  const caption = plainText(html).length < max && !RICH_RE.test(html) && !PHRASES_RE.test(html) && !CONTENT_RE.test(html) && !leadWriteTask(html);
  return caption ? [] : kept;
}

/** Вправа, яку не зробити без тексту над нею (читання): текст стоїть на тій самій сторінці */
function needsText(b: Extract<PageBlock, { k: 'embed' }>, section: string): boolean {
  if (b.kind === 'exam') return true;
  return b.kind === 'grammar' && (/czyta|tekst|читан|read/i.test(section) || /[?&]blocks=t\d/.test(b.src));
}

/** Вікно з кількома вправами → по одній: та сама адреса (на ній тримаються збережені відповіді) + `only=` */
function splitWindow(b: Extract<PageBlock, { k: 'embed' }>): { id: string | null; label: string; block: Extract<PageBlock, { k: 'embed' }> }[] {
  const shown = exerciseBlocks(b.src);
  if (!shown.length) return [{ id: null, label: cleanLabel(b.title), block: b }];
  if (shown.length === 1) return [{ id: null, label: cleanLabel(shown[0].title || b.title), block: b }];
  return shown.map((x) => ({
    id: x.id,
    label: cleanLabel(x.title || b.title),
    block: { ...b, src: `${b.src}${b.src.includes('?') ? '&' : '?'}only=${encodeURIComponent(x.id)}`, title: x.title || b.title },
  }));
}

/** Текст + вікно вправ → сторінки: (текст) і кожна вправа окремо */
function exercisePages(o: { key: string; section: string; num: string | null; lead: PageBlock[]; embed: Extract<PageBlock, { k: 'embed' }>; textUrl: (key: string) => string }): BookPage[] {
  const { key, section, num, embed } = o;
  const lead = trimLead(o.lead, embed.kind);
  const plain = plainText(lead.map((b) => (b.k === 'html' ? b.html : '')).join(' '));
  const big = lead.some((b) => b.k !== 'html' || /<(img|table)\b/i.test(b.html)) || plain.length >= LEAD_MIN_CHARS;
  const own = big && !needsText(embed, section);
  const out: BookPage[] = [];
  if (own) {
    const k = `${key}~text`;
    out.push({ key: k, section, num, label: lead.some((b) => b.k === 'video') ? 'Текст і відео' : 'Текст', kind: 'text', url: o.textUrl(k), blocks: lead, from: key, lead: true });
  }
  splitWindow(embed).forEach((x, i) => {
    out.push({
      // перша вправа лишає ключ старої сторінки
      key: i ? `${key}~${x.id}` : key,
      section,
      num,
      label: x.label,
      kind: x.block.kind,
      url: x.block.src,
      blocks: own ? [x.block] : [...lead, x.block],
      from: i ? key : undefined,
    });
  });
  return out;
}

export function buildPages(page: ParsedPage): BookPage[] {
  const base = `/learn/${page.meta.slug}`;
  const out: BookPage[] = [];
  if (page.goal) {
    out.push({
      key: 'goal',
      section: 'Po tej lekcji potrafisz',
      num: null,
      label: 'Cele lekcji',
      kind: 'goal',
      url: `${base}?step=goal`,
      // заголовок і 🎯 малює сама сторінка
      blocks: [
        {
          k: 'html',
          html: page.goal.replace(/<p>\s*<b>[^<]*potrafisz[^<]*<\/b>\s*<\/p>\s*/i, '').replace(/🎯\s*/g, ''),
        },
      ],
    });
  }
  for (const sec of page.sections) {
    if (sec.kind !== 'lecture') continue;
    // текст до першого заголовка (пробні іспити, короткі сторінки) — сторінка з назвою уроку
    const label = sec.label || page.meta.title;
    const sp = sec.label ? splitNumbered(label) : { num: null, title: label };
    const num = sp.num;
    // емодзі з заголовка розділу лишаються в тексті уроку, а в навігації їх заміняють іконки
    const title = stripEmoji(sp.title);
    // заголовок розділу малює сама сторінка — з тексту його прибираємо
    const blocks = sec.blocks
      .map((b) => (b.k === 'html' ? { ...b, html: b.html.replace(/<h2\b[^>]*>[\s\S]*?<\/h2>\s*/g, '') } : b))
      .filter((b) => b.k !== 'html' || b.html.trim());
    let buf: PageBlock[] = [];
    let i = 0;
    for (const b of blocks) {
      if (isLocalEmbed(b) && b.k === 'embed') {
        const key = `${sec.id}~${i++}`;
        out.push(...exercisePages({ key, section: title, num, lead: buf, embed: b, textUrl: (k) => `${base}?step=${encodeURIComponent(k)}` }));
        buf = [];
      } else buf.push(b);
    }
    if (hasContent(buf)) {
      const key = `${sec.id}~${i++}`;
      out.push({
        key,
        section: title,
        num,
        label: buf.some((b) => b.k === 'video') ? 'Текст і відео' : 'Текст',
        kind: 'text',
        url: `${base}?step=${encodeURIComponent(key)}`,
        blocks: buf,
      });
    }
  }
  numberRepeats(out);
  return out;
}

/** «📖 Czytanie» → «Czytanie» */
export function stripEmoji(s: string): string {
  return s.replace(/^(?:\p{Extended_Pictographic}|\uFE0F|\u200D|\s)+/u, '').trim() || s;
}

/**
 * Підпис вправи для учня: технічні позначки груп («Ćwiczenia gramatyczne — g2-g3», «powtórka g1–g3»)
 * потрібні авторові, а в навігації виглядають як код. Авторський номер блоку з JSON («3. Powinienem…»)
 * теж прибираємо: у навігації сторінки нумеруються за розділом — 3.1, 3.2…
 */
function cleanLabel(s: string): string {
  const out = stripExNum(s.replace(/^[a-z]+\d+\s*·\s*/i, ''))
    .replace(/\s*(?:[—–-]\s*)?\bg\d+(?:\s*[-–]\s*g\d+)?\s*$/i, '')
    .replace(/\s*[—–-]\s*$/, '')
    .trim();
  return out || s;
}

/** однакові підписи в межах розділу («Ćwiczenia gramatyczne» двічі) → «… · 1», «… · 2» */
function numberRepeats(pages: BookPage[]) {
  let start = 0;
  for (let i = 1; i <= pages.length; i++) {
    if (i < pages.length && pages[i].section === pages[start].section && pages[i].num === pages[start].num) continue;
    const group = pages.slice(start, i).filter((p) => p.kind !== 'text' && p.kind !== 'goal');
    const count = new Map<string, number>();
    for (const p of group) count.set(p.label, (count.get(p.label) ?? 0) + 1);
    const n = new Map<string, number>();
    for (const p of group) {
      if ((count.get(p.label) ?? 0) < 2) continue;
      const k = (n.get(p.label) ?? 0) + 1;
      n.set(p.label, k);
      p.label = `${p.label} · ${k}`;
    }
    start = i;
  }
}

/** Текст перед вправою вартий окремої сторінки: читання, теорія, таблиця, фото чи відео */
function hasLead(blocks: PageBlock[]): boolean {
  const lead = blocks.filter((b) => !isLocalEmbed(b));
  if (lead.some((b) => b.k !== 'html')) return true; // відео або зовнішнє вікно
  const html = lead.map((b) => (b.k === 'html' ? b.html : '')).join('');
  if (/<(img|table)\b/i.test(html)) return true;
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length >= LEAD_MIN_CHARS;
}

/**
 * Кроки заняття в класі. Вправа відкривається в класі окремим вікном (так її стабільно видно
 * викладачеві), тож текст перед нею — читання, теорія,
 * таблиця — йде окремим кроком «Текст» прямо перед вправою. Раніше цього кроку не було, і в класі учень
 * не бачив, наприклад, листа, на який відповідав у «prawda czy fałsz».
 */
export function buildSteps(page: ParsedPage): ClassStep[] {
  const base = `/learn/${page.meta.slug}`;
  const out: ClassStep[] = [];
  for (const { key, section, num, label, kind, url, blocks } of buildPages(page)) {
    const sec = num ? `${num}. ${section}` : section;
    const exercise = kind !== 'text' && kind !== 'goal';
    if (exercise && hasLead(blocks)) {
      out.push({
        key: `${key}~text`,
        section: sec,
        label: blocks.some((b) => b.k === 'video') ? 'Текст і відео' : 'Текст',
        kind: 'text',
        // сторінка кроку показує текст цієї сторінки без її вправи (embeds="external")
        url: `${base}?step=${encodeURIComponent(key)}`,
      });
    }
    out.push({ key, section: sec, label, kind, url });
  }
  // та сама вправа двічі (напр. два вікна vocab поспіль): з однаковою адресою «Далі» стояло на місці,
  // бо поточний крок шукається за адресою. Повторам додаємо параметр, який сторінка вправи ігнорує.
  const seen = new Map<string, number>();
  for (const st of out) {
    const n = (seen.get(st.url) ?? 0) + 1;
    seen.set(st.url, n);
    if (n > 1) st.url = `${st.url}${st.url.includes('?') ? '&' : '?'}n=${n}`;
  }
  return out;
}

/**
 * Список лекцій (лише шапки). Раніше кожен виклик повністю розбирав усі лекції (markdown → HTML,
 * блоки, вправи) заради назви й обкладинки — /learn, /dashboard, /words чекали на це щоразу.
 * Тепер читаємо тільки frontmatter, а результат тримаємо в пам'яті: у продакшні файли лекцій
 * незмінні в межах деплою. Ключ кешу — мова й те, чи діє `.uk.json` (applyUkMap залежить від запиту).
 */
const listCache = new Map<string, PageMeta[]>();

export function listPages(locale: Locale = DEFAULT_LOCALE): PageMeta[] {
  if (!existsSync(DIR)) return [];
  const key = `${locale}:${applyUkMap(locale) ? 1 : 0}${applyUkMap(locale, 'x-ru') ? 1 : 0}`;
  const cached = process.env.NODE_ENV === 'production' ? listCache.get(key) : undefined;
  if (cached) return [...cached];
  const list = readdirSync(DIR)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const slug = f.replace(/\.md$/, '');
      const raw = localized(slug, readFileSync(path.join(DIR, f), 'utf8'), locale);
      return metaFromData(slug, parseFrontmatter(raw).data);
    })
    .sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9) || a.title.localeCompare(b.title, 'pl'));
  // після перенумерації — ще раз за новим номером: копія «-ru» стає одразу за оригіналом
  const numbered = numberCourses(list).sort(
    (a, b) => (a.number ?? 1e9) - (b.number ?? 1e9) || a.title.localeCompare(b.title, 'pl')
  );
  listCache.set(key, numbered);
  return [...numbered];
}

/** Номер уроку на сайті (місце в курсі) для однієї лекції */
export function courseNumber(slug: string, locale: Locale = DEFAULT_LOCALE): number | undefined {
  return listPages(locale).find((p) => p.slug === slug)?.number;
}

export function loadPage(slug: string, locale: Locale = DEFAULT_LOCALE): ParsedPage | null {
  if (!SLUG_RE.test(slug)) return null;
  const file = path.join(DIR, `${slug}.md`);
  if (!existsSync(file)) return null;
  const src = readFileSync(file, 'utf8');
  const loc = localized(slug, src, locale);
  let page: ParsedPage;
  if (loc === src) page = parsePage(slug, src);
  else {
    const source = parsePage(slug, src);
    page = parsePage(slug, loc, { goal: !!source.goal });
    keepSourceIds(page, source);
  }
  // номер уроку — місце в курсі, як у списку лекцій
  page.meta.number = courseNumber(slug, locale) ?? page.meta.number;
  return page;
}

/**
 * Ключі кроків (`?step=розділ~n`) рахуються з id розділу, а id — із заголовка. У перекладі заголовок
 * інший, тож у викладача й учня з різними мовами кроки розходилися: клас відкривав учневі не ту сторінку,
 * а його власне гортання викладач не впізнавав. Тому id розділів (і саму картку цілей) беремо з оригіналу, за порядком.
 * Якорі змісту (`toc`) лишаються як є — вони ведуть на заголовки в перекладеному тексті.
 */
function keepSourceIds(page: ParsedPage, source: ParsedPage) {
  if (source.sections.length !== page.sections.length) return;
  page.sections.forEach((s, i) => {
    s.id = source.sections[i].id;
  });
}

/** Сторінка «TEACHER · …» до лекції (лише для викладача) — файл з тим самим slug */
export function loadTeacherPage(slug: string): ParsedPage | null {
  if (!SLUG_RE.test(slug)) return null;
  const file = path.join(TEACHER_DIR, `${slug}.md`);
  if (!existsSync(file)) return null;
  return parsePage(slug, readFileSync(file, 'utf8'));
}

export function listTeacherPages(): PageMeta[] {
  if (!existsSync(TEACHER_DIR)) return [];
  return readdirSync(TEACHER_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((f) => parsePage(f.replace(/\.md$/, ''), readFileSync(path.join(TEACHER_DIR, f), 'utf8')).meta);
}

/** Лекції по курсах: курси з більшою кількістю лекцій — вище, «Без курсу» — завжди внизу; всередині — порядок курсу */
/**
 * Порядок категорій на /learn (25.11): спершу курси з нуля (A0–A1), далі A2, B1 і граматика,
 * потім професійні курси, наприкінці — підготовка до іспитів і самі іспити.
 * Новий модуль: додай код у відповідну групу тут (усередині групи — за кількістю уроків).
 */
const COURSE_RANK: Record<string, number> = {
  'pl-a1': 10, 'pl-a0-en': 11, 'ru-a0': 12, 'ka-a0': 16, 'pl-a1-en': 13, 'pl-start-en': 12.5, 'pl-kpk1': 14, 'pl-kp': 15,
  'pl-a2': 20, 'pl-czasy': 21,
  'pl-b1-group': 30, 'pl-gram-ru': 31, 'pl-gram-b2': 32, 'pl-bledy': 33,
  'pl-ksieg': 40, 'pl-nier': 41, 'pl-trener': 42, 'pl-preg': 43, 'pl-remont': 44, 'pl-arch': 45, 'pl-b1-auto': 46, 'pl-prawko': 47,
  'pl-telc-mow': 49, 'pl-telc-b1': 50, 'pl-telc-probny': 51, 'pl-b1-cert': 52, 'pl-b2-cert': 53,
};

export function groupByCourse<T extends PageMeta>(pages: T[]): { code: string; title: string; pages: T[] }[] {
  const map = new Map<string, { code: string; title: string; pages: T[] }>();
  for (const p of pages) {
    const code = p.module ?? '';
    const g = map.get(code) ?? { code, title: p.moduleTitle ?? (p.module || 'Без курсу'), pages: [] };
    g.pages.push(p);
    map.set(code, g);
  }
  const rank = (c: string) => (c ? (COURSE_RANK[c] ?? 90) : 99);
  return [...map.values()].sort(
    (a, b) => rank(a.code) - rank(b.code) || b.pages.length - a.pages.length || a.title.localeCompare(b.title, 'uk')
  );
}

/**
 * Сторінки домашки (/hw): так само, як у лекції, — кожна вправа на своїй сторінці, текст (відео, письмо)
 * окремо. Ті самі сторінки гортає учень і бачить викладач у «Дивитися» та «Відповідях».
 */
export function buildHomeworkPages(page: ParsedPage): BookPage[] {
  const url = `/learn/${page.meta.slug}/hw`;
  const out: BookPage[] = [];
  page.sections
    .filter((sec) => sec.kind === 'homework')
    .forEach((sec, i) => {
      const sp = sec.label ? splitNumbered(sec.label) : { num: null, title: page.meta.title };
      const section = stripEmoji(sp.title);
      const blocks = sec.blocks
        .map((b) => (b.k === 'html' ? { ...b, html: b.html.replace(/<h2\b[^>]*>[\s\S]*?<\/h2>\s*/g, '') } : b))
        .filter((b) => b.k !== 'html' || b.html.trim());
      let written = 0;
      let n = 0;
      let buf: PageBlock[] = [];
      const push = (p: BookPage) => {
        out.push({ ...p, hw: { secId: sec.id, written } });
        // ключі полів відповіді рахуються по розділу — див. HomeworkBlocks
        for (const b of p.blocks) if (b.k === 'html') written += splitHomeworkHtml(b.html).filter((x) => isWriteTask(plainText(x))).length;
      };
      const text = () => {
        if (hasContent(buf)) push({ key: `${sec.id}~hw${i}~${n++}`, section, num: sp.num, label: textLabel(buf), kind: 'text', url, blocks: buf });
        buf = [];
      };
      for (const b of blocks) {
        if (isLocalEmbed(b) && b.k === 'embed') {
          // письмове завдання над вправою не чіпаємо: під ним поле відповіді
          const write = buf.some((x) => x.k === 'html' && isWriteTask(plainText(x.html)));
          if (write) text();
          exercisePages({ key: `${sec.id}~hw${i}~${n++}`, section, num: sp.num, lead: buf, embed: b, textUrl: () => url }).forEach(push);
          buf = [];
        } else buf.push(b);
      }
      text();
    });
  numberRepeats(out);
  return out;
}

/** Підпис текстової сторінки домашки — її перший підзаголовок («✍️ Pisanie» → «Pisanie») */
function textLabel(blocks: PageBlock[]): string {
  for (const b of blocks) {
    const h = b.k === 'html' ? b.html.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i) : null;
    if (h) return stripEmoji(plainText(h[1]));
  }
  return blocks.some((b) => b.k === 'video') ? 'Текст і відео' : 'Текст';
}

/**
 * Шматок лекції для граматичного довідника (/grammar): розділ «## » з порядковим номером `h2`
 * і в ньому підрозділ «### » з номером `h3` (-1 — текст до першого «### », null — увесь розділ).
 * Рахується за рядками так само, як у scripts/build_grammar_handbook.py. Вікна вправ і відео
 * прибираються: довідник показує вправи окремо.
 */
export function loadPageChunk(slug: string, h2: number, h3: number | null, locale: Locale = DEFAULT_LOCALE): PageBlock[] | null {
  if (!SLUG_RE.test(slug)) return null;
  const file = path.join(DIR, `${slug}.md`);
  if (!existsSync(file)) return null;
  const { body } = parseFrontmatter(localized(slug, readFileSync(file, 'utf8'), locale));
  const lines = body.split('\n');
  let n2 = -1;
  let n3 = -1;
  const out: string[] = [];
  for (const line of lines) {
    if (line.startsWith('## ')) {
      n2++;
      n3 = -1;
      continue;
    }
    if (n2 !== h2) continue;
    if (line.startsWith('### ')) n3++;
    if (h3 === null || n3 === h3) out.push(line);
  }
  if (!out.length) return null;
  const blocks = parseBlocks(out.join('\n')).filter((b) => b.k === 'html');
  return blocks.length ? blocks : null;
}

/**
 * Чи читається лекція мовою `locale`: пояснення написані цією мовою (glossLang, типово uk)
 * або для неї є карта перекладу, яка зараз застосовується.
 */
export function pageSpeaks(slug: string, gloss: string, locale: Locale): boolean {
  if (gloss === locale) return true;
  return applyUkMap(locale, slug) && !!pageTranslations(slug, locale);
}
