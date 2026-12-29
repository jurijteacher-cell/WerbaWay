/**
 * Яке слово лекції вибрав учень: під пальцем (режим вибору) або виділене.
 * Слово часто розбите на вузли (`książk<b>ą</b>`), тож текст блоку збираємо докупи;
 * речення навколо — контекст для перекладу й приклад на картці.
 */
export type Picked = { text: string; sentence: string; range: Range };

const WORD = /[\p{L}\p{M}\u0301]+(?:['’‑-][\p{L}\p{M}\u0301]+)*/gu;
/** довше — це вже не слово для картки, а копіювання тексту */
const MAX_WORDS = 6;
const MAX_CHARS = 80;

type Flat = { text: string; nodes: { node: Text; at: number }[] };

const inline = (el: Element) => {
  const d = el.ownerDocument.defaultView?.getComputedStyle(el).display ?? 'block';
  return d === 'inline' || d === 'contents';
};
function blockOf(node: Node): Element | null {
  let el = node.nodeType === 1 ? (node as Element) : node.parentElement;
  while (el && el.parentElement && inline(el)) el = el.parentElement;
  return el;
}

/** Текст блоку; межі вкладених блоків і <br> — перенос рядка, щоб сусідні клітинки не злипались в одне слово */
function flatten(root: Element): Flat {
  const nodes: Flat['nodes'] = [];
  let text = '';
  let prev: Element | null = null;
  const walk = root.ownerDocument.createTreeWalker(root, 5 /* ELEMENT | TEXT */);
  for (let n: Node | null = walk.nextNode(); n; n = walk.nextNode()) {
    if (n.nodeType === 1) {
      if ((n as Element).tagName === 'BR') text += '\n';
      continue;
    }
    if (/^(SCRIPT|STYLE)$/.test(n.parentElement?.tagName ?? '')) continue;
    const b = blockOf(n);
    if (prev && b !== prev) text += '\n';
    prev = b;
    nodes.push({ node: n as Text, at: text.length });
    text += (n as Text).data;
  }
  return { text, nodes };
}

function rangeOf(f: Flat, from: number, to: number): Range | null {
  const a = f.nodes.find((x) => from >= x.at && from < x.at + x.node.length);
  const b = f.nodes.find((x) => to > x.at && to <= x.at + x.node.length);
  if (!a || !b) return null;
  const r = a.node.ownerDocument.createRange();
  r.setStart(a.node, from - a.at);
  r.setEnd(b.node, to - b.at);
  return r;
}

function sentenceAt(text: string, from: number, to: number): string {
  const before = text.slice(0, from).match(/[^.!?…\n]*$/)?.[0] ?? '';
  const after = text.slice(to).match(/^[^.!?…\n]*[.!?…]?/)?.[0] ?? '';
  return (before + text.slice(from, to) + after).replace(/\s+/g, ' ').trim().slice(0, 400);
}

const picked = (f: Flat, from: number, to: number): Picked | null => {
  const range = rangeOf(f, from, to);
  return range && { text: f.text.slice(from, to).replace(/\s+/g, ' ').trim(), sentence: sentenceAt(f.text, from, to), range };
};

/** Слово під точкою (координати — вікна цього документа). Працює і на кнопках вправ. */
export function wordAtPoint(doc: Document, x: number, y: number): Picked | null {
  const el = doc.elementFromPoint(x, y);
  if (!el || el.closest('input, textarea, select, [contenteditable="true"]')) return null;
  const block = blockOf(el);
  if (!block) return null;
  const f = flatten(block);
  // великий контейнер (торкнулися порожнього місця між блоками) — не перебираємо всю сторінку
  if (f.text.length > 20000) return null;
  let close: Picked | null = null; // палець трохи схибив: беремо, лише якщо точно ні в що не влучив
  const pad = 4;
  for (const m of f.text.matchAll(WORD)) {
    const to = m.index! + m[0].length;
    const r = rangeOf(f, m.index!, to);
    // слово з чужого шару (зворот картки, накладений блок) пропускаємо
    if (!r || (!el.contains(r.startContainer) && blockOf(r.startContainer) !== block)) continue;
    for (const q of Array.from(r.getClientRects())) {
      if (x < q.left - pad || x > q.right + pad || y < q.top - pad || y > q.bottom + pad) continue;
      const p = picked(f, m.index!, to);
      if (x >= q.left && x <= q.right && y >= q.top && y <= q.bottom) return p;
      close ??= p;
    }
  }
  return close;
}

/** Виділене слово чи коротка фраза, вирівняні до меж слів; null — кнопку не показуємо. */
export function wordFromSelection(doc: Document): Picked | null {
  const sel = doc.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const raw = sel.toString().trim();
  if (!raw || raw.length > MAX_CHARS || /\n/.test(raw)) return null;
  const r = sel.getRangeAt(0);
  const at = r.commonAncestorContainer;
  const el = at.nodeType === 1 ? (at as Element) : at.parentElement;
  if (!el || el.closest('input, textarea, button, [contenteditable="true"], .ww-dock, .ww-pick')) return null;
  const block = blockOf(at);
  if (!block) return null;
  const f = flatten(block);
  let from = -1;
  let to = -1;
  for (const { node, at: pos } of f.nodes) {
    if (!r.intersectsNode(node)) continue;
    const s = node === r.startContainer ? r.startOffset : 0;
    const e = node === r.endContainer ? r.endOffset : node.length;
    if (e <= s) continue;
    if (from < 0) from = pos + s;
    to = pos + e;
  }
  if (from < 0) return null;
  const words = [...f.text.matchAll(WORD)].filter((m) => m.index! < to && m.index! + m[0].length > from);
  if (!words.length || words.length > MAX_WORDS) return null;
  const last = words[words.length - 1];
  const p = picked(f, words[0].index!, last.index! + last[0].length);
  return p && !/[\n_]/.test(f.text.slice(words[0].index!, last.index!)) && p.text.length <= MAX_CHARS ? p : null;
}
