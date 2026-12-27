import { textTokens, toHtml } from '@/lib/editor/model';

/**
 * Поле з текстом ↔ markdown. Абзац, список чи таблиця, яких не торкалися, повертаються дослівно
 * (звіряємо з копією, зробленою під час відкриття), змінені — складаються заново.
 */

type Snap = { html: string; raw: string };
export type Loaded = Snap[];

const BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'TABLE', 'BLOCKQUOTE', 'HR', 'PRE']);

export function load(root: HTMLElement, md: string): Loaded {
  root.innerHTML = '';
  const snaps: Loaded = [];
  for (const tk of textTokens(md)) {
    const box = document.createElement('div');
    box.innerHTML = tk.html;
    // одиночний тег або текст без тега («<b>…» на початку рядка) — теж абзац
    const only = box.children.length === 1 && BLOCKS.has(box.children[0].tagName) && !hasOwnText(box);
    const el = only ? (box.children[0] as HTMLElement) : Object.assign(document.createElement('p'), { innerHTML: tk.html });
    // переноси рядків у файлі — не переноси на сторінці
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const rm: Text[] = [];
    for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
      if (/^\s*\n\s*$/.test(n.data) && n.parentElement && /^(UL|OL|TABLE|THEAD|TBODY|TR|LI|BLOCKQUOTE)$/.test(n.parentElement.tagName)) rm.push(n);
      else if (n.data.includes('\n')) n.data = n.data.replace(/[ \t]*\n[ \t]*/g, ' ');
    }
    rm.forEach((n) => n.remove());
    el.querySelectorAll('td,th').forEach((c) => c.childNodes.length || (c.innerHTML = '<br>'));
    el.dataset.i = String(snaps.length);
    root.appendChild(el);
    snaps.push({ html: el.outerHTML, raw: tk.raw });
  }
  if (!root.children.length) root.innerHTML = '<p><br></p>';
  return snaps;
}

const hasOwnText = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
const esc = (s: string) => s.replace(/&(?=#?\w+;)/g, '&amp;').replace(/<(?=[a-z/!])/gi, '&lt;');
const escMd = (s: string) => esc(s).replace(/([\\`*_[\]~])/g, '\\$1');

type Ctx = { strict: boolean; cell: boolean };

function inline(n: Node, c: Ctx): string {
  if (n.nodeType === 3) {
    const s = (n as Text).data.replace(/\u200b/g, '').replace(/\n/g, ' ');
    const out = c.strict ? escMd(s) : esc(s);
    return c.cell ? out.replace(/\|/g, '\\|') : out;
  }
  if (n.nodeType !== 1) return '';
  const el = n as HTMLElement;
  const kids = () => [...el.childNodes].map((x) => inline(x, c)).join('');
  const wrap = (t: string) => {
    const s = kids();
    return s.replace(/<br>/g, '').trim() ? `<${t}>${s}</${t}>` : s;
  };
  switch (el.tagName) {
    case 'BR':
      return '<br>';
    case 'B':
    case 'STRONG':
      return /^(normal|400)$/.test(el.style.fontWeight) ? kids() : wrap('b');
    case 'I':
    case 'EM':
      return wrap('i');
    case 'S':
    case 'DEL':
    case 'STRIKE':
      return wrap('s');
    case 'U':
      return wrap('u');
    case 'SMALL':
    case 'SUB':
    case 'SUP':
      return wrap(el.tagName.toLowerCase());
    case 'CODE':
      return `\`${el.textContent ?? ''}\``;
    case 'A': {
      const href = el.getAttribute('href') ?? '';
      const s = kids();
      return /^(https?:|mailto:|\/|#)/.test(href) && s.trim() ? `[${s}](${href.replace(/\s/g, '%20').replace(/\)/g, '%29')})` : s;
    }
    case 'IMG': {
      const src = el.getAttribute('src') ?? '';
      return /^(https?:|\/)/.test(src) ? `![${(el.getAttribute('alt') ?? '').replace(/[[\]]/g, '')}](${src})` : '';
    }
    case 'SPAN': {
      const style = el.getAttribute('style') ?? '';
      if (el.hasAttribute('color') || /^color:\s*[a-z]+;?$/.test(style)) {
        const at = [...el.attributes].map((a) => ` ${a.name}="${a.value}"`).join('');
        return `<span${at}>${kids()}</span>`;
      }
      // Safari й вставлений текст ставлять стилі замість тегів
      let s = kids();
      if (/font-weight:\s*(bold|[6-9]00)/.test(style) && s.trim()) s = `<b>${s}</b>`;
      if (/font-style:\s*italic/.test(style) && s.trim()) s = `<i>${s}</i>`;
      return s;
    }
    case 'INPUT':
    case 'SCRIPT':
    case 'STYLE':
    case 'META':
    case 'TITLE':
      return '';
    default:
      return BLOCKS.has(el.tagName) && el.nextSibling ? `${kids()}<br>` : kids();
  }
}

const inner = (el: Node, c: Ctx) =>
  [...el.childNodes]
    .map((x) => inline(x, c))
    .join('')
    .replace(/^(\s|<br>)+|(\s|<br>)+$/g, '');

function list(el: HTMLElement, c: Ctx, pad: string): string {
  const ol = el.tagName === 'OL';
  const start = Number(el.getAttribute('start')) || 1;
  const rows: string[] = [];
  for (const li of [...el.children] as HTMLElement[]) {
    // Chrome інколи кладе вкладений список просто в список
    if (/^(UL|OL)$/.test(li.tagName)) {
      rows.push(list(li, c, `${pad}${ol ? '   ' : '  '}`));
      continue;
    }
    const own = document.createElement('div');
    const subs: HTMLElement[] = [];
    for (const n of [...li.childNodes]) {
      if (n.nodeType === 1 && /^(UL|OL)$/.test((n as HTMLElement).tagName)) subs.push(n as HTMLElement);
      else own.appendChild(n.cloneNode(true));
    }
    const s = inner(own, c);
    if (!s && !subs.length) continue;
    rows.push(`${pad}${ol ? `${start}. ` : '- '}${s}`);
    for (const x of subs) rows.push(list(x, c, `${pad}${ol ? '   ' : '  '}`));
  }
  return rows.join('\n');
}

function table(el: HTMLElement, c: Ctx): string {
  const rows = [...el.querySelectorAll('tr')].map((tr) => [...tr.children].map((td) => inner(td, { ...c, cell: true })));
  if (!rows.length) return '';
  const w = Math.max(...rows.map((r) => r.length));
  const line = (r: string[]) => `| ${Array.from({ length: w }, (_, i) => r[i] || ' ').join(' | ')} |`;
  const align = [...(el.querySelector('tr')?.children ?? [])].map((x) => {
    const a = x.getAttribute('align') ?? (x as HTMLElement).style.textAlign;
    return a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---';
  });
  return [line(rows[0]), `| ${Array.from({ length: w }, (_, i) => align[i] ?? '---').join(' | ')} |`, ...rows.slice(1).map(line)].join('\n');
}

function one(el: HTMLElement, c: Ctx): string {
  switch (el.tagName) {
    case 'H1':
    case 'H2':
    case 'H3': {
      const s = inner(el, c).replace(/<br>/g, ' ').replace(/^<b>([\s\S]*)<\/b>$/, '$1');
      return s && `### ${s}`;
    }
    case 'H4':
    case 'H5':
    case 'H6': {
      const s = inner(el, c).replace(/<br>/g, ' ');
      return s && `#### ${s}`;
    }
    case 'UL':
    case 'OL':
      return list(el, c, '');
    case 'TABLE':
      return table(el, c);
    case 'BLOCKQUOTE':
      return blocks(el, c)
        .map((s) => s.split('\n').map((l) => `> ${l}`).join('\n'))
        .join('\n>\n');
    case 'HR':
      return '---';
    default:
      return inner(el, c);
  }
}

/** Вузли верхнього рівня → шматки markdown (розплутує <p><ul>…, <div><p>… після вставки) */
function blocks(root: Node, c: Ctx): string[] {
  const out: string[] = [];
  let line: Node[] = [];
  const flush = () => {
    if (!line.length) return;
    const p = document.createElement('p');
    line.forEach((x) => p.appendChild(x.cloneNode(true)));
    const s = inner(p, c);
    if (s) out.push(s);
    line = [];
  };
  for (const n of [...root.childNodes]) {
    if (n.nodeType === 1 && BLOCKS.has((n as HTMLElement).tagName)) {
      flush();
      const el = n as HTMLElement;
      const mixed = /^(P|DIV)$/.test(el.tagName) && [...el.children].some((x) => BLOCKS.has(x.tagName));
      if (mixed) out.push(...blocks(el, c));
      else {
        const s = one(el, c);
        if (s) out.push(s);
      }
    } else if (n.nodeType === 1 && [...(n as HTMLElement).children].some((x) => BLOCKS.has(x.tagName))) {
      flush();
      out.push(...blocks(n, c));
    } else line.push(n);
  }
  flush();
  return out;
}

const squash = (s: string | null) => (s ?? '').replace(/[\s\u200b\u00a0]+/g, '');
const holder = (el: HTMLElement) => {
  const d = document.createElement('div');
  d.appendChild(el.cloneNode(true));
  return d;
};

/** Рядок, який markdown прочитав би як список чи заголовок («- так», «1. Ania», «# …»), — екрануємо початок */
const guardStart = (s: string) => s.replace(/^(\s*)([-+>#]|\d+(?=[.)]\s))/, (_, a, b) => (/\d/.test(b) ? `${a}${b}\\` : `${a}\\${b}`)).replace(/^(\d+)\\([.)])/, '$1\\$2');

function elementMd(el: HTMLElement): string[] {
  const src = holder(el);
  const loose = blocks(src, { strict: false, cell: false });
  const text = squash(el.textContent);
  const check = (parts: string[]) => {
    const d = document.createElement('div');
    d.innerHTML = toHtml(parts.join('\n\n'));
    const tag = d.children[0]?.tagName;
    const plain = /^(P|DIV)$/.test(el.tagName) && ![...el.children].some((x) => BLOCKS.has(x.tagName));
    return squash(d.textContent) === text && (!plain || !tag || tag === 'P' || !BLOCKS.has(tag));
  };
  if (check(loose)) return loose;
  const strict = blocks(src, { strict: true, cell: false });
  return check(strict) ? strict : strict.map((s) => (/^(P|DIV)$/.test(el.tagName) ? guardStart(s) : s));
}

export function save(root: HTMLElement, snaps: Loaded): string {
  let out = '';
  let prev = -2;
  const used = new Set<number>();
  const push = (s: string, i: number) => {
    // сусіди, яких не торкалися, лишаються впритул, як у файлі («### …» і таблиця в наступному рядку)
    if (out && !(i >= 0 && i === prev + 1)) out = `${out.replace(/\s*$/, '')}\n\n`;
    out += s;
    prev = i;
  };
  const stray = document.createElement('div');
  const flush = () => {
    if (!stray.childNodes.length) return;
    for (const s of blocks(stray, { strict: false, cell: false })) push(s, -2);
    stray.innerHTML = '';
  };
  for (const n of [...root.childNodes]) {
    if (n.nodeType !== 1 || !BLOCKS.has((n as HTMLElement).tagName)) {
      stray.appendChild(n.cloneNode(true));
      continue;
    }
    flush();
    const el = n as HTMLElement;
    const i = el.dataset.i ? Number(el.dataset.i) : -1;
    if (i >= 0 && !used.has(i) && snaps[i]?.html === el.outerHTML) {
      used.add(i);
      push(snaps[i].raw, i);
      continue;
    }
    for (const s of elementMd(el)) push(s, -2);
  }
  flush();
  return out.trim();
}

/** Текст до курсора (разом із його абзацом) і після — щоб вставити туди фото чи вправу */
export function splitAt(root: HTMLElement, snaps: Loaded, node: Node | null): [string, string] {
  let top = node;
  while (top && top.parentNode !== root) top = top.parentNode;
  const a = document.createElement('div');
  const b = document.createElement('div');
  let after = !top;
  for (const n of [...root.childNodes]) {
    (after && top ? b : a).appendChild(n.cloneNode(true));
    if (n === top) after = true;
  }
  return [save(a, snaps), save(b, snaps)];
}

/** Вставлений текст (Word, Google Docs, сайти) → чистий HTML без чужих стилів */
export function cleanPaste(html: string, plain: string): string {
  if (html) {
    const d = new DOMParser().parseFromString(html, 'text/html');
    d.querySelectorAll('script,style,meta,link,title,img,svg,button,input').forEach((x) => x.remove());
    const md = blocks(d.body, { strict: false, cell: false }).join('\n\n');
    if (md) return toHtml(md).replace(/\n/g, '');
  }
  const div = document.createElement('div');
  const paras = plain.replace(/\r/g, '').split(/\n{2,}/).filter((x) => x.trim());
  for (const p of paras) {
    const el = document.createElement('p');
    p.split('\n').forEach((l, i) => {
      if (i) el.appendChild(document.createElement('br'));
      el.appendChild(document.createTextNode(l));
    });
    div.appendChild(el);
  }
  return paras.length === 1 ? (div.firstElementChild as HTMLElement).innerHTML : div.innerHTML;
}
