'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Eye, GripVertical, History, ImagePlus, Plus, Redo2, Trash2, Undo2 } from 'lucide-react';
import { useT } from '@/i18n/client';
import { EX_DEFS, fileProblems, problems, typeOf } from '@/lib/editor/exercises';
import { BLOCK_KINDS, embedSrc, fileOf, toHtml, type Block, type CalloutBlock, type ExBlock, type Json } from '@/lib/editor/model';
import { isVideoFile, youtubeId } from '@/lib/editor/media';
import type { CourseInfo, EditorData } from '@/lib/editor/server';
import { isCaption } from '@/lib/pages/lead';
import type { EmbedKind } from '@/lib/pages/pages';
import { EmbedFrame } from '@/components/lesson/EmbedFrame';
import { BlockForm, FileForm } from './ExerciseForm';
import { Grow } from './fields';
import { Dialog, ImageDialog, VideoDialog, uploadMedia, useUploadError } from './MediaDialog';
import { RichText, flushText } from './RichText';
import { canCopy, copyBlock, exJson, insertBlock, moveBlock, openState, removeBlock, setBlock, setExJson, setMeta, span, splitText, stepTarget, toFiles, type Insert, type State } from './state';
import '@/components/lesson/lesson.css';
import './editor.css';

const LEVELS = ['A0', 'A1', 'A2', 'B1', 'B2'];
const TONES = ['yellow', 'purple', 'blue', 'green', 'red', 'orange', 'gray'];
const EMOJI = '📘 📖 📚 🧩 🎯 🏁 🏠 💡 📌 ⚠️ ✏️ ✍️ 💬 🗣️ 🧰 🗂️ 🔑 🎬 🖼️ 🎧 🎓 📝 ✅ ❓ ⏱️ 📧 📞 🗓️ 🧠 🔢 🔁 🔗 👋 👨‍👩‍👧 🧑‍💼 👶 🩺 💊 🏥 🏦 💶 🛒 🛍️ 👗 ☕ 🍽️ 🥐 🍎 🚆 🚌 🚗 ✈️ 🏖️ 🗺️ 🏔️ 🌳 🌧️ ❄️ 🐶 🐱 🎉 🎁 🎵 ⚽ 💻 🔧 🏗️ 🇵🇱'.split(' ');
const KIND_NAME: Record<string, [string, string]> = {
  vocab: ['📚', 'Картки слів'], 'comm-tasks': ['💬', 'Розмовні картки'], pictures: ['🖼️', 'Опис фото'], slides: ['🎬', 'Презентація'], 'mock-exam': ['🎓', 'Пробний іспит'], dialogi: ['💬', 'Діалоги'], pisanie: ['✍️', 'Диктант'], notes: ['📒', 'Нотатки'],
};

type Save = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict' | 'auth';
type Ask = { what: 'insert'; at: number } | { what: 'image'; at?: number; id?: string } | { what: 'video'; at?: number; id?: string } | { what: 'cover' } | { what: 'history' } | { what: 'issues'; list: string[] } | null;
const post = (body: unknown, method = 'POST') => fetch('/api/learn/editor', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export default function LectureEditor({ data }: { data: EditorData }) {
  const t = useT();
  const router = useRouter();
  const { slug } = data;
  const [st, setSt] = useState<State>(() => openState(data.page, data.files, data.changed));
  const ref = useRef(st);
  const [epoch, setEpoch] = useState(0);
  const past = useRef<{ s: State; tag: string; at: number }[]>([]);
  const future = useRef<State[]>([]);
  const [ask, setAsk] = useState<Ask>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: boolean } | null>(null);
  const [stale, setStale] = useState(data.stale);
  const [hasDraft, setHasDraft] = useState(data.hasDraft);
  const [publishing, setPublishing] = useState(false);
  const [drop, setDrop] = useState<number | null>(null);
  const drag = useRef<string | null>(null);
  const say = useUploadError();

  /* ── збереження ── */
  const [save, setSave] = useState<Save>(data.hasDraft ? 'saved' : 'idle');
  const sv = useRef({ rev: data.rev, base: data.baseHash, dirty: false, busy: null as Promise<boolean> | null, timer: null as ReturnType<typeof setTimeout> | null, stop: false });

  const saveNow = useCallback(
    async (force = false): Promise<boolean> => {
      const x = sv.current;
      flushText();
      if (x.timer) clearTimeout(x.timer);
      x.timer = null;
      while (x.busy) await x.busy;
      if (x.stop && !force) return false;
      if (!x.dirty && !force) return true;
      x.dirty = false;
      setSave('saving');
      x.busy = (async () => {
        const s = ref.current;
        const r = await post({ slug, title: s.doc.meta.title ?? '', files: toFiles(slug, s), rev: x.rev, baseHash: x.base, force }, 'PUT').catch(() => null);
        if (r?.ok) {
          x.rev = ((await r.json()) as { rev: number }).rev;
          x.stop = false;
          setHasDraft(true);
          setSave(x.dirty ? 'dirty' : 'saved');
          return true;
        }
        x.dirty = true;
        if (r?.status === 409 || r?.status === 403) {
          x.stop = true;
          setSave(r.status === 409 ? 'conflict' : 'auth');
        } else {
          setSave('error');
          x.timer = setTimeout(() => void saveNow(), 6000);
        }
        return false;
      })();
      const ok = await x.busy;
      x.busy = null;
      return ok;
    },
    [slug]
  );

  const later = useCallback(() => {
    const x = sv.current;
    x.dirty = true;
    if (x.stop) return;
    setSave((v) => (v === 'saving' ? v : 'dirty'));
    if (x.timer) clearTimeout(x.timer);
    x.timer = setTimeout(() => void saveNow(), 1200);
  }, [saveNow]);

  useEffect(() => {
    const x = sv.current;
    const warn = (e: BeforeUnloadEvent) => {
      flushText();
      if (x.dirty || x.busy) {
        void saveNow();
        e.preventDefault();
      }
    };
    const hide = () => document.visibilityState === 'hidden' && void saveNow();
    window.addEventListener('beforeunload', warn);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('visibilitychange', hide);
      void saveNow();
    };
  }, [saveNow]);

  /* ── зміни й скасування ── */
  const apply = useCallback(
    (tag: string, fn: (s: State) => State) => {
      const s = ref.current;
      const next = fn(s);
      if (next === s) return;
      const top = past.current[past.current.length - 1];
      const now = Date.now();
      // поспіль у тому самому полі — один крок скасування
      if (tag && top?.tag === tag && now - top.at < 1500) top.at = now;
      else past.current.push({ s, tag, at: now });
      if (past.current.length > 120) past.current.shift();
      future.current = [];
      ref.current = next;
      setSt(next);
      later();
    },
    [later]
  );

  const jump = useCallback(
    (dir: -1 | 1) => {
      flushText();
      const s = ref.current;
      const to = dir < 0 ? past.current.pop()?.s : future.current.pop();
      if (!to) return;
      if (dir < 0) future.current.push(s);
      else past.current.push({ s, tag: '', at: 0 });
      ref.current = to;
      setSt(to);
      setEpoch((e) => e + 1);
      setToast(null);
      later();
    },
    [later]
  );

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if ((e.target as HTMLElement).closest?.('.le-modal')) return;
      const k = e.key.toLowerCase();
      if (k === 'z' || k === 'y' || e.code === 'KeyZ') {
        e.preventDefault();
        jump(k === 'y' || e.shiftKey ? 1 : -1);
      } else if (k === 's' || e.code === 'KeyS') {
        e.preventDefault();
        void saveNow();
      }
    };
    window.addEventListener('keydown', f, true);
    return () => window.removeEventListener('keydown', f, true);
  }, [jump, saveNow]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(id);
  }, [toast]);

  /** Новий блок має бути видно, а перше поле — готове до набору */
  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(focus);
    setFocus(null);
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 140 || r.bottom > innerHeight - 40) window.scrollTo({ top: scrollY + r.top - 150, behavior: 'smooth' });
    (el.querySelector('[data-autofocus] textarea, [data-autofocus] input, .le-editable, .le-form textarea') as HTMLElement | null)?.focus({ preventScroll: true });
  }, [focus]);

  const insert = (at: number, what: Insert) => {
    flushText();
    const r = insertBlock(ref.current, slug, at, what);
    apply('', () => r.s);
    setAsk(null);
    const b = r.s.doc.blocks.find((x) => x.id === r.id);
    if (b?.t === 'ex') setOpen(r.id);
    setFocus(r.id);
  };

  const move = useCallback((id: string, dir: -1 | 1) => {
    flushText();
    const bs = ref.current.doc.blocks;
    const to = stepTarget(bs, bs.findIndex((b) => b.id === id), dir);
    if (to == null) return;
    apply('', (s) => moveBlock(s, id, to));
    setFocus(id);
  }, [apply]);

  const remove = useCallback((id: string, whole = false) => {
    flushText();
    apply('', (s) => removeBlock(s, id, whole));
    setToast({ text: t('Видалено.'), undo: true });
  }, [apply, t]);

  const copy = useCallback((id: string) => {
    flushText();
    const r = copyBlock(ref.current, slug, id);
    apply('', () => r.s);
    setFocus(r.id);
  }, [apply, slug]);

  const patch = useCallback((id: string, p: Partial<Block>) => apply(`${id}:${Object.keys(p).join()}`, (s) => setBlock(s, id, p)), [apply]);
  const setEx = useCallback((b: ExBlock, json: Json) => apply(`${b.id}:json`, (s) => setExJson(s, b, json)), [apply]);
  const cut = useCallback((id: string, before: string, after: string) => {
    const r = splitText(ref.current, id, before, after);
    if (r.s !== ref.current) apply('', () => r.s);
    setAsk({ what: 'insert', at: r.at });
  }, [apply]);

  /* ── фото з буфера чи перетягнуті на сторінку ── */
  const addFiles = async (list: FileList | File[], at: number) => {
    const files = [...list].filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
    for (const f of files) {
      setToast({ text: t('Завантажую…') });
      try {
        const url = await uploadMedia(slug, f);
        insert(at++, f.type.startsWith('image/') ? { image: { src: url, alt: '' } } : { video: { url, title: f.name.replace(/\.[^.]*$/, '') } });
        setToast(null);
      } catch (e) {
        setToast({ text: say(e) });
      }
    }
  };
  const indexAt = (y: number) => {
    const els = [...document.querySelectorAll<HTMLElement>('[data-block]')];
    const i = els.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    return i < 0 ? els.length : i;
  };
  const onPaste = (e: ClipboardEvent) => {
    const files = [...e.clipboardData.files];
    if (!files.length || (e.target as HTMLElement).closest('.le-modal')) return;
    e.preventDefault();
    const cur = (e.target as HTMLElement).closest('[data-block]')?.id;
    const i = ref.current.doc.blocks.findIndex((b) => b.id === cur);
    void addFiles(files, i < 0 ? ref.current.doc.blocks.length : i + 1);
  };
  const onDrop = (e: DragEvent) => {
    if ((e.target as HTMLElement).closest('.le-modal')) return;
    const at = indexAt(e.clientY);
    setDrop(null);
    if (drag.current) {
      e.preventDefault();
      flushText();
      const id = drag.current;
      drag.current = null;
      apply('', (s) => moveBlock(s, id, at));
    } else if (e.dataTransfer.files.length) {
      e.preventDefault();
      void addFiles(e.dataTransfer.files, at);
    }
  };

  /* ── публікація ── */
  async function publish() {
    flushText();
    setPublishing(true);
    sv.current.dirty = true;
    if (!(await saveNow())) return setPublishing(false);
    const r = await post({ action: 'publish', slug, files: toFiles(slug, ref.current) }).catch(() => null);
    if (r?.status === 422) {
      setPublishing(false);
      return setAsk({ what: 'issues', list: [...new Set(((await r.json()) as { issues: string[] }).issues)] });
    }
    if (!r?.ok) {
      setPublishing(false);
      return setToast({ text: t('Не вдалося опублікувати. Чернетка збережена, спробуй ще раз.') });
    }
    sv.current.dirty = false;
    sv.current.stop = true;
    // сервер перечитує лекції раз на дві секунди: чекаємо, щоб одразу показати нову
    await new Promise((x) => setTimeout(x, 2000));
    router.push(`/learn/${slug}`);
    router.refresh();
  }

  async function reset(ask: string) {
    if (!window.confirm(ask)) return;
    sv.current.stop = true;
    sv.current.dirty = false;
    if (sv.current.timer) clearTimeout(sv.current.timer);
    const r = await post({ action: 'discard', slug }).catch(() => null);
    if (!r?.ok) return setToast({ text: t('Не вдалося. Спробуй ще раз.') });
    if (data.live) window.location.reload();
    else window.location.assign('/learn');
  }

  const { doc } = st;
  const blocks = doc.blocks;
  const meta = doc.meta;
  const sections = blocks.filter((b): b is Extract<Block, { t: 'section' }> => b.t === 'section');
  const have = new Set(blocks.flatMap((b) => (b.t === 'ex' && b.lesson === slug ? [b.kind] : [])));
  const word: Record<Save, string> = {
    idle: data.live ? t('Опубліковано') : t('Чернетка'),
    dirty: t('Зберігаю…'),
    saving: t('Зберігаю…'),
    saved: t('Чернетку збережено'),
    error: t('Немає зв’язку, пробую ще'),
    conflict: t('Не збережено'),
    auth: t('Не збережено'),
  };

  return (
    <main className="lp-root le-root" onPaste={onPaste}>
      <div className="le-bar">
        <div className="le-bar-in">
          <Link href={data.live ? `/learn/${slug}` : '/learn'} className="le-icon-btn" aria-label={data.live ? t('До лекції') : t('До курсу')} title={data.live ? t('До лекції') : t('До курсу')}>
            <ArrowLeft size={18} aria-hidden />
          </Link>
          <span className="le-state" data-state={save} role="status">{word[save]}</span>
          <span className="le-bar-gap" />
          <button type="button" className="le-icon-btn" disabled={!past.current.length} onClick={() => jump(-1)} aria-label={t('Скасувати')} title={`${t('Скасувати')} · Ctrl+Z`}>
            <Undo2 size={18} aria-hidden />
          </button>
          <button type="button" className="le-icon-btn" disabled={!future.current.length} onClick={() => jump(1)} aria-label={t('Повернути')} title={`${t('Повернути')} · Ctrl+Shift+Z`}>
            <Redo2 size={18} aria-hidden />
          </button>
          <button type="button" className="le-icon-btn" onClick={() => setAsk({ what: 'history' })} aria-label={t('Попередні версії')} title={t('Попередні версії')}>
            <History size={18} aria-hidden />
          </button>
          <button
            type="button"
            className="ww-btn ww-btn-secondary ww-btn-sm"
            onClick={async () => {
              if (await saveNow()) router.push(`/teacher/editor/${slug}/preview`);
            }}
          >
            <Eye size={16} aria-hidden /> <span className="le-hide-s">{t('Перегляд')}</span>
          </button>
          <button type="button" className="ww-btn ww-btn-primary ww-btn-sm" disabled={publishing || (!hasDraft && save === 'idle')} onClick={() => void publish()}>
            {publishing ? t('Публікую…') : t('Опублікувати')}
          </button>
        </div>
      </div>

      {save === 'conflict' && (
        <Notice text={t('Цю лекцію щойно змінили в іншій вкладці чи на іншому пристрої.')}>
          <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => { sv.current.dirty = false; window.location.reload(); }}>{t('Відкрити ту версію')}</button>
          <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => void saveNow(true)}>{t('Залишити мою')}</button>
        </Notice>
      )}
      {save === 'auth' && (
        <Notice text={t('Вхід на сайт закінчився. Увійди в новій вкладці й повернись сюди: текст на місці.')}>
          <a href="/login" target="_blank" className="ww-btn ww-btn-secondary ww-btn-sm">{t('Увійти')}</a>
          <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => void saveNow(true)}>{t('Зберегти')}</button>
        </Notice>
      )}
      {stale && save !== 'conflict' && (
        <Notice text={t('Лекцію на сайті оновили вже після того, як ти почав цю чернетку.')}>
          <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => void reset(t('Чернетку буде стерто, відкриється лекція з сайту. Продовжити?'))}>{t('Взяти з сайту')}</button>
          <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => { sv.current.base = data.liveHash; setStale(false); later(); }}>{t('Залишити чернетку')}</button>
        </Notice>
      )}

      <Hero key={epoch} s={st} courses={data.courses} slug={slug} onMeta={(p) => apply(`meta:${Object.keys(p).join()}`, (s) => setMeta(s, p))} onCover={() => setAsk({ what: 'cover' })} />

      <div className="le-layout">
        <nav className="le-rail" aria-label={t('Розділи')}>
          {sections.length > 0 && (
            <ol>
              {sections.map((b) => (
                <li key={b.id}>
                  <a
                    href={`#${b.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      const el = document.getElementById(b.id);
                      if (el) window.scrollTo({ top: scrollY + el.getBoundingClientRect().top - 150, behavior: 'smooth' });
                    }}
                  >
                    <span aria-hidden="true">{b.icon || '·'}</span> {b.title || t('Без назви')}
                  </a>
                </li>
              ))}
            </ol>
          )}
        </nav>

        <div
          className="le-page lp-prose"
          onDragOver={(e) => {
            if (!drag.current && !e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            const i = indexAt(e.clientY);
            if (i !== drop) setDrop(i);
          }}
          onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDrop(null)}
          onDrop={onDrop}
        >
          {blocks.map((b, i) => {
            const nextEx = b.t === 'text' ? captionFor(blocks, i) : null;
            return (
              <div key={`${b.id}:${epoch}`} id={b.id} className="le-block" data-block={b.t} data-open={open === b.id || undefined} data-drop={drop === i || undefined}>
                <Gap onClick={() => { flushText(); setAsk({ what: 'insert', at: i }); }} label={t('Додати сюди')} />
                <Tools b={b} first={stepTarget(blocks, i, -1) == null} last={stepTarget(blocks, i, 1) == null} many={span(blocks, i) > 1} onMove={move} onCopy={canCopy(b) ? copy : undefined} onDelete={remove} drag={drag} onDragEnd={() => setDrop(null)} />
                <BlockView
                  b={b}
                  slug={slug}
                  json={b.t === 'ex' ? exJson(st, b) : null}
                  win={b.t === 'ex' ? doc.wins[b.win]?.src : undefined}
                  shared={b.t === 'ex' ? data.shared[b.lesson] : undefined}
                  open={open === b.id}
                  onOpen={setOpen}
                  patch={patch}
                  setEx={setEx}
                  onInsert={cut}
                  onPick={setAsk}
                  flush={saveNow}
                />
                {nextEx && b.t === 'text' && b.md.trim() && isCaption(toHtml(b.md), nextEx) && (
                  <p className="le-caption">
                    {t('Короткий підпис перед вправою учень не бачить.')}{' '}
                    <button type="button" onClick={() => apply('', (s) => ({ ...s, doc: { ...s.doc, blocks: s.doc.blocks.map((x) => (x.id === b.id ? { id: b.id, t: 'callout', tone: 'yellow', icon: '💡', md: b.md } : x)) } }))}>
                      {t('Зробити плашкою, щоб бачив')}
                    </button>
                  </p>
                )}
              </div>
            );
          })}
          <div className="le-end" data-drop={drop === blocks.length || undefined}>
            <button type="button" className="ww-btn ww-btn-secondary" onClick={() => { flushText(); setAsk({ what: 'insert', at: blocks.length }); }}>
              <Plus size={17} aria-hidden /> {t('Додати')}
            </button>
            {hasDraft && (
              <button type="button" className="le-quiet" onClick={() => void reset(data.live ? t('Стерти всі зміни цієї чернетки? На сайті лишиться опублікована лекція.') : t('Видалити цю чернетку? Повернути її не вийде.'))}>
                {data.live ? t('Відкинути зміни') : t('Видалити чернетку')}
              </button>
            )}
          </div>
        </div>
      </div>

      {ask?.what === 'insert' && <InsertDialog have={have} onClose={() => setAsk(null)} onPick={(x) => (x === 'image' || x === 'video' ? setAsk({ what: x, at: ask.at }) : insert(ask.at, x))} />}
      {ask?.what === 'image' && (
        <ImageDialog
          slug={slug}
          onClose={() => setAsk(null)}
          onPick={(p) => {
            if (ask.id) patch(ask.id, { src: p.src, alt: p.alt } as Partial<Block>);
            else insert(ask.at ?? 0, { image: p });
            setAsk(null);
          }}
        />
      )}
      {ask?.what === 'video' && (
        <VideoDialog
          slug={slug}
          initial={ask.id ? (blocks.find((b) => b.id === ask.id) as Extract<Block, { t: 'video' }>) : undefined}
          onClose={() => setAsk(null)}
          onPick={(v) => {
            if (ask.id) patch(ask.id, v as Partial<Block>);
            else insert(ask.at ?? 0, { video: v });
            setAsk(null);
          }}
        />
      )}
      {ask?.what === 'cover' && (
        <ImageDialog
          slug={slug}
          cover
          onClose={() => setAsk(null)}
          onPick={(p) => {
            apply('', (s) => setMeta(s, { cover: p.src }));
            setAsk(null);
          }}
        />
      )}
      {ask?.what === 'history' && <HistoryDialog slug={slug} onClose={() => setAsk(null)} before={() => { sv.current.stop = true; sv.current.dirty = false; if (sv.current.timer) clearTimeout(sv.current.timer); }} />}
      {ask?.what === 'issues' && (
        <Dialog title={t('Перед публікацією треба виправити')} onClose={() => setAsk(null)}>
          <ul className="le-issues">{ask.list.map((x) => <li key={x}>{x}</li>)}</ul>
          <button type="button" className="ww-btn ww-btn-primary" onClick={() => setAsk(null)}>{t('Зрозуміло')}</button>
        </Dialog>
      )}
      {toast && (
        <div className="le-toast" role="status">
          {toast.text}
          {toast.undo && <button type="button" onClick={() => jump(-1)}>{t('Повернути')}</button>}
        </div>
      )}
    </main>
  );
}

/** Вид вправи, перед якою стоїть короткий текст (між ними й до початку розділу більше нічого немає) */
function captionFor(blocks: Block[], i: number): string | null {
  const next = blocks[i + 1];
  if (next?.t !== 'ex') return null;
  const prev = blocks[i - 1];
  return !prev || prev.t === 'section' || prev.t === 'ex' ? next.kind : null;
}

function Notice({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="le-notice" role="alert">
      <p>{text}</p>
      <div>{children}</div>
    </div>
  );
}

const Gap = memo(function Gap({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" className="le-gap" onClick={onClick} aria-label={label} title={label}>
      <Plus size={15} aria-hidden />
    </button>
  );
});

function Tools({ b, first, last, many, onMove, onCopy, onDelete, drag, onDragEnd }: { b: Block; first: boolean; last: boolean; many: boolean; onMove: (id: string, d: -1 | 1) => void; onCopy?: (id: string) => void; onDelete: (id: string, whole?: boolean) => void; drag: { current: string | null }; onDragEnd: () => void }) {
  const t = useT();
  return (
    <div className="le-ctl">
      <span
        className="le-icon-btn le-grip"
        draggable
        title={t('Перетягни на нове місце')}
        onDragStart={(e) => {
          drag.current = b.id;
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', ' ');
          const box = e.currentTarget.closest('.le-block');
          if (box) e.dataTransfer.setDragImage(box, 20, 20);
        }}
        onDragEnd={() => {
          drag.current = null;
          onDragEnd();
        }}
      >
        <GripVertical size={16} aria-hidden />
      </span>
      <button type="button" className="le-icon-btn" disabled={first} onClick={() => onMove(b.id, -1)} aria-label={t('Вище')} title={t('Вище')}>
        <ArrowUp size={16} aria-hidden />
      </button>
      <button type="button" className="le-icon-btn" disabled={last} onClick={() => onMove(b.id, 1)} aria-label={t('Нижче')} title={t('Нижче')}>
        <ArrowDown size={16} aria-hidden />
      </button>
      {onCopy && b.t !== 'section' && (
        <button type="button" className="le-icon-btn" onClick={() => onCopy(b.id)} aria-label={t('Копія')} title={t('Копія')}>
          <Copy size={15} aria-hidden />
        </button>
      )}
      {b.t === 'section' && many && (
        <button type="button" className="le-more is-danger" onClick={() => onDelete(b.id, true)}>
          {t('Видалити весь розділ')}
        </button>
      )}
      <button type="button" className="le-icon-btn is-danger" onClick={() => onDelete(b.id)} aria-label={b.t === 'section' ? t('Видалити лише заголовок') : t('Видалити')} title={b.t === 'section' ? t('Видалити лише заголовок') : t('Видалити')}>
        <Trash2 size={16} aria-hidden />
      </button>
    </div>
  );
}

/** Емодзі-іконка: список або своя */
function IconPick({ value, onChange, className, label }: { value: string; onChange: (v: string) => void; className: string; label: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-label={label} title={label}>
        {value || '＋'}
      </button>
      {open && (
        <Dialog title={label} onClose={() => setOpen(false)}>
          <div className="le-emoji">
            {EMOJI.map((e) => (
              <button key={e} type="button" onClick={() => { onChange(e); setOpen(false); }}>{e}</button>
            ))}
          </div>
          <input
            className="ww-input"
            placeholder={t('або встав свій емодзі')}
            aria-label={t('або встав свій емодзі')}
            onChange={(e) => {
              const m = e.target.value.trim().match(/^\p{Regional_Indicator}{2}|^\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*/u);
              if (m) {
                onChange(m[0]);
                setOpen(false);
              }
            }}
          />
        </Dialog>
      )}
    </>
  );
}

/* ── блоки ── */

type ViewProps = {
  b: Block;
  slug: string;
  json: Json | null;
  /** адреса вікна у файлі: у ній може бути ?part= */
  win?: string;
  shared?: string[];
  open: boolean;
  onOpen: (id: string | null) => void;
  patch: (id: string, p: Partial<Block>) => void;
  setEx: (b: ExBlock, json: Json) => void;
  onInsert: (id: string, before: string, after: string) => void;
  onPick: (a: Ask) => void;
  flush: () => Promise<boolean>;
};

const BlockView = memo(function BlockView({ b, slug, json, win, shared, open, onOpen, patch, setEx, onInsert, onPick, flush }: ViewProps) {
  const t = useT();
  switch (b.t) {
    case 'section':
      return (
        <h2 className="le-h2">
          {b.num && <span className="lp-num" aria-hidden="true">{b.num}</span>}
          <IconPick className={b.icon ? 'le-emoji-btn' : 'le-emoji-btn is-empty'} value={b.icon} onChange={(v) => patch(b.id, { icon: v } as Partial<Block>)} label={t('Іконка розділу')} />
          <span data-autofocus className="le-h2-text">
            <Grow oneLine className="le-plain" value={b.title} onChange={(v) => patch(b.id, { title: v } as Partial<Block>)} placeholder={t('Назва розділу')} aria-label={t('Назва розділу')} />
          </span>
        </h2>
      );
    case 'text':
      return <RichText md={b.md} onChange={(md) => patch(b.id, { md } as Partial<Block>)} onInsert={(x, y) => onInsert(b.id, x, y)} />;
    case 'callout':
      return <Callout b={b} patch={patch} />;
    case 'toggle':
      return (
        <div className="lp-toggle le-toggle">
          <span data-autofocus>
            <Grow oneLine className="le-plain" value={b.summary.replace(/<[^>]+>/g, '')} onChange={(v) => patch(b.id, { summary: v } as Partial<Block>)} placeholder={t('Заголовок: що сховано всередині')} aria-label={t('Заголовок розгортки')} />
          </span>
          <RichText md={b.md} onChange={(md) => patch(b.id, { md } as Partial<Block>)} placeholder={t('Текст, який відкриється')} />
        </div>
      );
    case 'image':
      return (
        <figure className="le-media">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="lp-img" src={b.src} alt={b.alt} />
          <figcaption>
            <Grow oneLine value={b.alt} onChange={(v) => patch(b.id, { alt: v } as Partial<Block>)} placeholder={t('Що на фото й хто автор')} aria-label={t('Опис фото')} />
            <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => onPick({ what: 'image', id: b.id })}>{t('Замінити')}</button>
          </figcaption>
        </figure>
      );
    case 'video': {
      const id = youtubeId(b.url);
      return (
        <figure className="le-media">
          <div className="lp-video">
            {id ? (
              <iframe src={`https://www.youtube-nocookie.com/embed/${id}`} title={b.title} loading="lazy" allowFullScreen />
            ) : isVideoFile(b.url) ? (
              <video src={b.url} controls preload="metadata" playsInline aria-label={b.title} />
            ) : null}
          </div>
          <figcaption>
            <Grow oneLine value={b.title} onChange={(v) => patch(b.id, { title: v } as Partial<Block>)} placeholder={t('Назва відео')} aria-label={t('Назва відео')} />
            <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => onPick({ what: 'video', id: b.id })}>{t('Замінити')}</button>
          </figcaption>
        </figure>
      );
    }
    case 'embed':
      return (
        <div className="le-ex">
          <div className="le-ex-head is-static">
            <span className="le-ex-icon" aria-hidden="true">🌐</span>
            <span className="le-ex-text"><b>{b.title}</b><small>{b.src.replace(/^https?:\/\//, '')}</small></span>
          </div>
        </div>
      );
    case 'ex':
      return <Exercise b={b} slug={slug} json={json} win={win} shared={shared} open={open} onOpen={onOpen} setEx={setEx} flush={flush} />;
  }
});

function Callout({ b, patch }: { b: CalloutBlock; patch: ViewProps['patch'] }) {
  const t = useT();
  return (
    <aside className="lp-callout le-callout" data-tone={b.tone}>
      <IconPick className="lp-callout-icon le-emoji-btn" value={b.icon} onChange={(v) => patch(b.id, { icon: v } as Partial<Block>)} label={t('Іконка плашки')} />
      <div className="lp-callout-body">
        <RichText md={b.md} onChange={(md) => patch(b.id, { md } as Partial<Block>)} placeholder={t('Правило, порада чи приклад')} />
      </div>
      <div className="le-tones" role="radiogroup" aria-label={t('Колір плашки')}>
        {TONES.map((x) => (
          <button key={x} type="button" role="radio" aria-checked={b.tone === x} className="lp-callout" data-tone={x} onClick={() => patch(b.id, { tone: x } as Partial<Block>)} aria-label={x} />
        ))}
      </div>
    </aside>
  );
}

function Exercise({ b, slug, json, win, shared, open, onOpen, setEx, flush }: Pick<ViewProps, 'slug' | 'json' | 'win' | 'shared' | 'open' | 'onOpen' | 'setEx' | 'flush'> & { b: ExBlock }) {
  const t = useT();
  const [tab, setTab] = useState<'edit' | 'see'>('edit');
  const [shot, setShot] = useState(0);
  const isBlock = b.block != null;
  const type = json && isBlock ? typeOf(json) : 'other';
  const def = EX_DEFS.find((x) => x.type === type);
  const [icon, name] = isBlock ? [def?.icon ?? '🧩', def?.name ?? 'Вправа'] : KIND_NAME[b.kind] ?? ['🧩', 'Вправа'];
  const n = Array.isArray(json?.items) ? json.items.length : 0;
  const bad = useMemo(() => (json ? (isBlock ? problems(json) : fileProblems(b.kind, json)) : []), [json, isBlock, b.kind]);
  const q = isBlock ? embedSrc(b.lesson, b.kind, [b.block!]) : win ?? embedSrc(b.lesson, b.kind);
  const src = q.replace(/^https?:\/\/[^/]+/, '');
  if (!json) {
    return (
      <div className="le-ex">
        <div className="le-ex-head is-static">
          <span className="le-ex-icon" aria-hidden="true">🧩</span>
          <span className="le-ex-text"><b>{b.title}</b><small>{t('Файлу цієї вправи немає.')}</small></span>
        </div>
      </div>
    );
  }
  return (
    <div className="le-ex" data-open={open || undefined}>
      <button type="button" className="le-ex-head" aria-expanded={open} onClick={() => { setTab('edit'); onOpen(open ? null : b.id); }}>
        <span className="le-ex-icon" aria-hidden="true">{icon}</span>
        <span className="le-ex-text">
          <b>{(/[?&]part=/.test(src) ? b.title : String(json.title ?? json.name ?? b.title)) || t(name)}</b>
          <small>
            {t(name)}
            {n > 0 && ` · ${t('пунктів: {n}', { n })}`}
          </small>
        </span>
        {bad.length > 0 && !open && <span className="le-warn">{t('Не заповнено')}</span>}
        <span className="le-ex-open">{open ? t('Згорнути') : t('Редагувати')}</span>
      </button>
      {open && (
        <div className="le-ex-body">
          <div className="le-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'edit'} onClick={() => setTab('edit')}>{t('Зміст')}</button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'see'}
              onClick={async () => {
                await flush();
                setShot((x) => x + 1);
                setTab('see');
              }}
            >
              {t('Як бачить учень')}
            </button>
          </div>
          {shared && <p className="le-note">{t('Ця вправа стоїть і в інших лекціях: {list}. Зміни буде видно й там.', { list: shared.slice(0, 3).join(', ') })}</p>}
          {tab === 'see' ? (
            <EmbedFrame key={shot} src={`${src}${src.includes('?') ? '&' : '?'}draft=${slug}`} title={b.title} kind={b.kind as EmbedKind} />
          ) : (
            <>
              {isBlock || BLOCK_KINDS.includes(b.kind) ? <BlockForm slug={slug} value={json} onChange={(j) => setEx(b, j)} /> : <FileForm slug={slug} kind={b.kind} part={/[?&]part=([^&]*)/.exec(src)?.[1]} value={json} onChange={(j) => setEx(b, j)} />}
              {bad.length > 0 && (
                <ul className="le-bad">
                  {bad.slice(0, 5).map((p, i) => <li key={i}>{p.text}</li>)}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ── шапка ── */

function Hero({ s, courses, slug, onMeta, onCover }: { s: State; courses: CourseInfo[]; slug: string; onMeta: (p: Record<string, string>) => void; onCover: () => void }) {
  const t = useT();
  const m = s.doc.meta;
  const course = courses.find((c) => c.code === m.module);
  const others = (course?.lessons ?? []).filter((l) => l.slug !== slug);
  const num = Number(m.number) || 0;
  const before = others.filter((l) => l.order < num || (l.order === num && l.slug < slug)).length;
  const place = (i: number) => {
    const a = others[i - 1]?.order;
    const b = others[i]?.order;
    const n = a == null ? (b == null ? 1 : b > 1 ? Math.ceil(b) - 1 : b / 2) : b == null ? Math.floor(a) + 1 : (a + b) / 2;
    onMeta({ number: String(+n.toFixed(5)) });
  };
  const [fresh, setFresh] = useState(false);
  return (
    <header className="lp-hero">
      <div className="lp-cover-wrap">
        {m.cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.cover} alt="" className="lp-cover" />
        ) : (
          <div className="lp-cover lp-cover-empty" />
        )}
        <div className="le-cover-btns">
          <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={onCover}>
            <ImagePlus size={16} aria-hidden /> {m.cover ? t('Змінити обкладинку') : t('Додати обкладинку')}
          </button>
        </div>
        <div className="lp-stripe" aria-hidden="true" />
      </div>
      <div className="lp-hero-body">
        <IconPick className="lp-icon le-icon" value={m.icon || '📘'} onChange={(v) => onMeta({ icon: v })} label={t('Іконка лекції')} />
        <h1>
          <Grow oneLine className="le-plain" value={m.title ?? ''} onChange={(v) => onMeta({ title: v })} placeholder={t('Назва лекції')} aria-label={t('Назва лекції')} />
        </h1>
        <div className="le-props">
          <label className="ww-field">
            <span>{t('Рівень')}</span>
            <select value={m.level ?? ''} onChange={(e) => onMeta({ level: e.target.value })}>
              {!LEVELS.includes(m.level ?? '') && <option value={m.level ?? ''}>{m.level || '—'}</option>}
              {LEVELS.map((l) => <option key={l}>{l}</option>)}
            </select>
          </label>
          {m.personal !== 'true' && (
            <>
              <label className="ww-field is-wide">
                <span>{t('Курс')}</span>
                {fresh ? (
                  <input value={m.moduleTitle ?? ''} autoFocus onChange={(e) => onMeta({ moduleTitle: e.target.value })} placeholder={t('Назва нового курсу')} />
                ) : (
                  <select
                    value={m.module ?? ''}
                    onChange={(e) => {
                      const c = courses.find((x) => x.code === e.target.value);
                      if (e.target.value === '+') {
                        setFresh(true);
                        onMeta({ module: `custom-${Math.random().toString(36).slice(2, 8)}`, moduleTitle: '', number: '1' });
                      } else if (c) onMeta({ module: c.code, moduleTitle: c.title, number: String(Math.floor(Math.max(0, ...c.lessons.filter((l) => l.slug !== slug).map((l) => l.order))) + 1) });
                    }}
                  >
                    {!course && <option value={m.module ?? ''}>{m.moduleTitle || t('Без курсу')}</option>}
                    {courses.map((c) => <option key={c.code} value={c.code}>{c.title}</option>)}
                    <option value="+">{t('＋ Новий курс')}</option>
                  </select>
                )}
              </label>
              {others.length > 0 && (
                <label className="ww-field is-wide">
                  <span>{t('Місце в курсі')}</span>
                  <select value={before} onChange={(e) => place(Number(e.target.value))}>
                    <option value={0}>{t('Перша в курсі')}</option>
                    {others.map((l, i) => <option key={l.slug} value={i + 1}>{t('Після: {title}', { title: l.title })}</option>)}
                  </select>
                </label>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}

/* ── вікна ── */

type InsertPick = Insert | 'image' | 'video';

function InsertDialog({ have, onPick, onClose }: { have: Set<string>; onPick: (x: InsertPick) => void; onClose: () => void }) {
  const t = useT();
  const page: [InsertPick, string, string, string][] = [
    ['text', '¶', 'Текст', 'абзаци, списки, підзаголовки'],
    ['section', '📌', 'Розділ', 'нова сторінка лекції'],
    ['image', '🖼️', 'Фото', 'з Unsplash або своє'],
    ['video', '🎬', 'Відео', 'YouTube або файл'],
    ['table', '▦', 'Таблиця', 'рядки й стовпці додаєш сам'],
    ['callout', '💡', 'Плашка', 'правило чи порада в кольорі'],
    ['toggle', '▸', 'Розгортка', 'сховане до кліку'],
  ];
  const cards = ([
    ['vocab', '📚', 'Картки слів', 'слово, переклад, приклад'],
    ['comm-tasks', '💬', 'Розмовні картки', 'ситуація і що сказати'],
    ['pictures', '🖼️', 'Опис фото', 'фото із запитаннями'],
  ] as [InsertPick, string, string, string][]).filter(([k]) => !have.has(k as string));
  const ex: [InsertPick, string, string, string][] = [
    ...EX_DEFS.map((d) => [{ ex: d.type }, d.icon, d.name, d.hint] as [InsertPick, string, string, string]),
    ['write-task', '🖊️', 'Письмове завдання', 'поле відповіді з перевіркою AI'],
  ];
  const group = (title: string, list: [InsertPick, string, string, string][]) =>
    list.length > 0 && (
      <section className="le-insert">
        <h3 className="ww-label">{title}</h3>
        <div>
          {list.map(([k, icon, name, hint]) => (
            <button key={name} type="button" onClick={() => onPick(k)}>
              <span aria-hidden="true">{icon}</span>
              <b>{t(name)}</b>
              <small>{t(hint)}</small>
            </button>
          ))}
        </div>
      </section>
    );
  return (
    <Dialog title={t('Що додати?')} onClose={onClose} wide>
      {group(t('Сторінка'), page)}
      {group(t('Вправи'), ex)}
      {group(t('Картки'), cards)}
    </Dialog>
  );
}

function HistoryDialog({ slug, onClose, before }: { slug: string; onClose: () => void; before: () => void }) {
  const t = useT();
  const [list, setList] = useState<{ id: number; title: string; created_at: string }[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    void fetch(`/api/learn/editor?slug=${slug}`)
      .then(async (r) => (r.ok ? setList(((await r.json()) as { versions: { id: number; title: string; created_at: string }[] }).versions) : setErr('x')))
      .catch(() => setErr('x'));
  }, [slug]);
  return (
    <Dialog title={t('Попередні версії')} onClose={onClose}>
      {err && <p className="le-err">{t('Не вдалося. Спробуй ще раз.')}</p>}
      {list?.length === 0 && <p className="le-note">{t('Версії з’являться після першої публікації з редактора.')}</p>}
      {!!list?.length && <p className="le-note">{t('Обрана версія відкриється як чернетка. На сайті нічого не зміниться, доки не опублікуєш.')}</p>}
      <ul className="le-versions">
        {list?.map((v, i) => (
          <li key={v.id}>
            <span>
              {new Date(v.created_at).toLocaleString('uk-UA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
              <small>{i === 0 ? t('остання опублікована') : v.title === '' ? t('до першої правки') : ''}</small>
            </span>
            <button
              type="button"
              className="ww-btn ww-btn-secondary ww-btn-sm"
              onClick={async () => {
                before();
                const r = await post({ action: 'restore', slug, id: v.id }).catch(() => null);
                if (r?.ok) window.location.reload();
                else setErr('x');
              }}
            >
              {t('Відкрити')}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
