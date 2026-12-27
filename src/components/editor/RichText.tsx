'use client';

import { memo, useCallback, useEffect, useRef, useState, type KeyboardEvent, type ClipboardEvent } from 'react';
import { Bold, Columns3, Heading3, Heading4, Italic, Link2, List, ListOrdered, Pilcrow, Plus, Rows3, Strikethrough, Unlink } from 'lucide-react';
import { useT } from '@/i18n/client';
import { cleanPaste, load, save, splitAt, type Loaded } from './richmd';

/** Поля, у яких ще не збережений останній набір: перед збереженням і публікацією їх «дописують» */
const pending = new Set<() => void>();
export const flushText = () => pending.forEach((f) => f());

type Tool = { icon: typeof Bold; label: string; run: () => void; on?: boolean };

/** Виділення як відстань від початку поля в символах: вузли команда може замінити, текст лишається */
function selectionOffsets(root: HTMLElement): [number, number] | null {
  const sel = window.getSelection();
  if (!sel?.rangeCount || !root.contains(sel.anchorNode)) return null;
  const r = sel.getRangeAt(0);
  const n = (node: Node, off: number) => {
    const x = document.createRange();
    x.selectNodeContents(root);
    x.setEnd(node, off);
    return x.toString().length;
  };
  return [n(r.startContainer, r.startOffset), n(r.endContainer, r.endOffset)];
}
function selectOffsets(root: HTMLElement, [a, z]: [number, number]) {
  if (a === 0 && z === 0) return;
  const find = (off: number): [Node, number] | null => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
      if (off <= n.data.length) return [n, off];
      off -= n.data.length;
    }
    return null;
  };
  const [from, to] = [find(a), find(z)];
  if (from && to) window.getSelection()?.setBaseAndExtent(...from, ...to);
}

const cellOf = () => {
  const n = window.getSelection()?.anchorNode;
  const el = (n?.nodeType === 1 ? (n as Element) : n?.parentElement)?.closest('td,th');
  return el as HTMLTableCellElement | null;
};

/** Текст лекції з форматуванням: виглядає так само, як в уроці */
export const RichText = memo(function RichText({ md, onChange, placeholder, autoFocus, onInsert }: { md: string; onChange: (md: string) => void; placeholder?: string; autoFocus?: boolean; onInsert?: (before: string, after: string) => void }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const snaps = useRef<Loaded>([]);
  const last = useRef(md);
  const change = useRef(onChange);
  change.current = onChange;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [active, setActive] = useState(false);
  const [empty, setEmpty] = useState(!md.trim());
  const [state, setState] = useState({ b: false, i: false, s: false, ul: false, ol: false, block: '', cell: false, link: false });
  const [url, setUrl] = useState<string | null>(null);
  const range = useRef<Range | null>(null);

  useEffect(() => {
    const el = ref.current!;
    snaps.current = load(el, md);
    if (autoFocus) el.focus();
    // вміст веде браузер: зовнішні зміни (скасування) приходять новим key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commit = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const el = ref.current;
    if (!el) return;
    const next = save(el, snaps.current);
    if (next !== last.current) {
      last.current = next;
      change.current(next);
    }
  }, []);

  const touched = useCallback(() => {
    setEmpty(!ref.current?.textContent?.trim() && !ref.current?.querySelector('table,li,img'));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(commit, 350);
  }, [commit]);

  useEffect(() => {
    const f = () => timer.current && commit();
    pending.add(f);
    return () => {
      f();
      pending.delete(f);
    };
  }, [commit]);

  const look = useCallback(() => {
    const sel = window.getSelection();
    if (!sel?.anchorNode || !ref.current?.contains(sel.anchorNode)) return;
    const q = (c: string) => {
      try {
        return document.queryCommandState(c);
      } catch {
        return false;
      }
    };
    const el = sel.anchorNode.nodeType === 1 ? (sel.anchorNode as Element) : sel.anchorNode.parentElement;
    setState({ b: q('bold'), i: q('italic'), s: q('strikeThrough'), ul: !!el?.closest('ul'), ol: !!el?.closest('ol'), block: el?.closest('h3,h4')?.tagName ?? '', cell: !!el?.closest('td,th'), link: !!el?.closest('a') });
  }, []);

  useEffect(() => {
    if (!active) return;
    document.addEventListener('selectionchange', look);
    return () => document.removeEventListener('selectionchange', look);
  }, [active, look]);

  const exec = (cmd: string, arg?: string) => {
    ref.current?.focus();
    document.execCommand('styleWithCSS', false, 'false');
    // Chrome після перетворення на список чи підзаголовок ставить курсор на початок рядка
    const keep = /List|formatBlock/.test(cmd) ? selectionOffsets(ref.current!) : null;
    document.execCommand(cmd, false, arg);
    if (keep) selectOffsets(ref.current!, keep);
    touched();
    look();
  };
  const block = (tag: 'H3' | 'H4') => exec('formatBlock', state.block === tag ? '<p>' : `<${tag}>`);

  const openLink = () => {
    const sel = window.getSelection();
    if (!sel?.rangeCount) return;
    range.current = sel.getRangeAt(0).cloneRange();
    setUrl('');
  };
  const applyLink = () => {
    const sel = window.getSelection();
    const r = range.current;
    let u = (url ?? '').trim();
    setUrl(null);
    if (!r || !sel || !u) return;
    if (!/^(https?:|mailto:|\/)/.test(u)) u = `https://${u}`;
    ref.current?.focus();
    sel.removeAllRanges();
    sel.addRange(r);
    if (r.collapsed) document.execCommand('insertHTML', false, `<a href="${u.replace(/"/g, '%22')}">${u.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</a>`);
    else document.execCommand('createLink', false, u);
    touched();
  };

  const tableOp = (op: 'row' | 'col' | '-row' | '-col') => {
    const cell = cellOf();
    const table = cell?.closest('table');
    const tr = cell?.closest('tr');
    if (!cell || !table || !tr) return;
    const i = [...tr.children].indexOf(cell);
    const rows = [...table.querySelectorAll('tr')];
    if (op === 'row') {
      const nr = document.createElement('tr');
      [...tr.children].forEach(() => (nr.appendChild(document.createElement('td')).innerHTML = '<br>'));
      const body = table.querySelector('tbody') ?? table.appendChild(document.createElement('tbody'));
      if (tr.closest('thead')) body.insertBefore(nr, body.firstChild);
      else tr.after(nr);
    } else if (op === 'col') {
      rows.forEach((r) => {
        const c = document.createElement(r.closest('thead') ? 'th' : 'td');
        c.innerHTML = '<br>';
        r.children[i]?.after(c);
      });
    } else if (op === '-row') {
      if (tr.closest('thead') || rows.length < 3) return table.remove(), touched();
      tr.remove();
    } else {
      if (tr.children.length < 2) return table.remove(), touched();
      rows.forEach((r) => r.children[i]?.remove());
    }
    touched();
  };

  const onKey = (e: KeyboardEvent) => {
    const cell = cellOf();
    if (e.key === 'Enter' && cell) {
      // у клітинці Enter — новий рядок, а не розрив таблиці
      e.preventDefault();
      document.execCommand('insertLineBreak');
      touched();
    } else if (e.key === 'Tab' && cell) {
      e.preventDefault();
      const all = [...cell.closest('table')!.querySelectorAll('td,th')];
      const next = all[all.indexOf(cell) + (e.shiftKey ? -1 : 1)] as HTMLElement | undefined;
      if (next) window.getSelection()?.selectAllChildren(next);
      else if (!e.shiftKey) tableOp('row');
    } else if (e.key === 'Enter' && !e.shiftKey && state.block) {
      // після підзаголовка — звичайний текст
      setTimeout(() => {
        const h = (window.getSelection()?.anchorNode as Node | null)?.parentElement?.closest('h3,h4') ?? (window.getSelection()?.anchorNode as Element | null);
        if (h && /^H[34]$/.test((h as Element).tagName) && !h.textContent?.trim()) document.execCommand('formatBlock', false, '<p>');
      });
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openLink();
    }
  };

  const onPaste = (e: ClipboardEvent) => {
    if ([...e.clipboardData.items].some((x) => x.kind === 'file') && !e.clipboardData.getData('text/plain')) return; // фото ловить редактор
    e.preventDefault();
    e.stopPropagation();
    const html = cellOf() ? '' : e.clipboardData.getData('text/html');
    document.execCommand('insertHTML', false, cleanPaste(html, e.clipboardData.getData('text/plain')));
    touched();
  };

  const tools: (Tool | null)[] = [
    { icon: Bold, label: t('Жирний'), run: () => exec('bold'), on: state.b },
    { icon: Italic, label: t('Курсив'), run: () => exec('italic'), on: state.i },
    { icon: Strikethrough, label: t('Закреслений'), run: () => exec('strikeThrough'), on: state.s },
    state.link ? { icon: Unlink, label: t('Прибрати посилання'), run: () => exec('unlink'), on: true } : { icon: Link2, label: t('Посилання'), run: openLink },
    null,
    { icon: Heading3, label: t('Підзаголовок'), run: () => block('H3'), on: state.block === 'H3' },
    { icon: Heading4, label: t('Малий підзаголовок'), run: () => block('H4'), on: state.block === 'H4' },
    { icon: List, label: t('Список'), run: () => exec('insertUnorderedList'), on: state.ul },
    { icon: ListOrdered, label: t('Нумерований список'), run: () => exec('insertOrderedList'), on: state.ol },
    { icon: Pilcrow, label: t('Звичайний текст'), run: () => (exec('removeFormat'), exec('formatBlock', '<p>')) },
  ];

  return (
    <div
      className="le-rich"
      onFocus={() => {
        setActive(true);
        document.execCommand('defaultParagraphSeparator', false, 'p');
      }}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setActive(false);
        setUrl(null);
        if (timer.current) commit();
      }}
    >
      {active && (
        <div className="le-tools-wrap">
          <div className="le-tools" role="toolbar" aria-label={t('Форматування тексту')} onMouseDown={(e) => (e.target as HTMLElement).tagName !== 'INPUT' && e.preventDefault()}>
            {url != null ? (
              <form
                className="le-link"
                onSubmit={(e) => {
                  e.preventDefault();
                  applyLink();
                }}
              >
                <input className="ww-input" autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" aria-label={t('Адреса посилання')} onKeyDown={(e) => e.key === 'Escape' && setUrl(null)} />
                <button type="submit" className="ww-btn ww-btn-secondary ww-btn-sm">{t('Додати')}</button>
              </form>
            ) : (
              <>
                {tools.map((x, i) =>
                  x ? (
                    <button key={x.label} type="button" className="le-tool" aria-label={x.label} title={x.label} aria-pressed={!!x.on} onClick={x.run}>
                      <x.icon size={17} aria-hidden />
                    </button>
                  ) : (
                    <span key={i} className="le-tools-sep" />
                  )
                )}
                {onInsert && (
                  <>
                    <span className="le-tools-sep" />
                    <button
                      type="button"
                      className="le-tool is-wide"
                      title={t('Вставити після цього абзацу фото, відео, вправу…')}
                      aria-label={t('Вставити після цього абзацу фото, відео, вправу…')}
                      onClick={() => {
                        commit();
                        onInsert(...splitAt(ref.current!, snaps.current, window.getSelection()?.anchorNode ?? null));
                      }}
                    >
                      <Plus size={17} aria-hidden /> {t('Вставити')}
                    </button>
                  </>
                )}
                {state.cell && (
                  <>
                    <span className="le-tools-sep" />
                    <button type="button" className="le-tool is-wide" onClick={() => tableOp('row')} title={t('Додати рядок')} aria-label={t('Додати рядок')}><Rows3 size={16} aria-hidden />+</button>
                    <button type="button" className="le-tool is-wide" onClick={() => tableOp('-row')} title={t('Видалити рядок')} aria-label={t('Видалити рядок')}><Rows3 size={16} aria-hidden />−</button>
                    <button type="button" className="le-tool is-wide" onClick={() => tableOp('col')} title={t('Додати стовпець')} aria-label={t('Додати стовпець')}><Columns3 size={16} aria-hidden />+</button>
                    <button type="button" className="le-tool is-wide" onClick={() => tableOp('-col')} title={t('Видалити стовпець')} aria-label={t('Видалити стовпець')}><Columns3 size={16} aria-hidden />−</button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
      <div
        ref={ref}
        className="le-editable"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={placeholder ?? t('Текст')}
        data-placeholder={placeholder ?? t('Напиши текст…')}
        data-empty={empty || undefined}
        spellCheck={false}
        onInput={touched}
        onKeyDown={onKey}
        onPaste={onPaste}
        onClick={(e) => (e.target as HTMLElement).closest('a') && e.preventDefault()}
      />
    </div>
  );
});
