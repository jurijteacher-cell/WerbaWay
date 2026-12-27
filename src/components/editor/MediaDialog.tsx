'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ImageUp, Search, X } from 'lucide-react';
import { useT } from '@/i18n/client';
import { shrink } from '@/lib/image-shrink';
import { IMAGE_EXT, MEDIA_BUCKET, MEDIA_MAX, VIDEO_EXT, isVideoFile, mediaExt, youtubeId } from '@/lib/editor/media';
import { createClient } from '@/lib/supabase/client';

export type Picked = { src: string; alt: string };
export type PickedVideo = { url: string; title: string };

/** Вікно поверх редактора: Esc і клік поза ним закривають */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const f = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', f);
    if (!box.current?.contains(document.activeElement)) box.current?.focus();
    return () => {
      window.removeEventListener('keydown', f);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="le-modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="le-modal-card" data-wide={wide || undefined} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header>
          <h2>{title}</h2>
          <button type="button" className="le-icon-btn" onClick={onClose} aria-label={t('Закрити')}>
            <X size={18} aria-hidden />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

/** Файл → Supabase Storage; фото стискаємо до 1600px */
export async function uploadMedia(slug: string, file: File): Promise<string> {
  let ext = mediaExt(file.name) ?? mediaExt(`x.${(file.type.split('/')[1] ?? '').replace('quicktime', 'mov')}`);
  if (!ext) throw new Error('type');
  let blob: Blob = file;
  if (IMAGE_EXT.includes(ext) && ext !== 'gif') {
    blob = await shrink(file, 1600, 0.85).catch(() => file);
    if (blob !== file) ext = 'jpg';
  }
  if (blob.size > MEDIA_MAX) throw new Error('size');
  const r = await fetch('/api/learn/editor/file', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug, name: `media.${ext}`, size: blob.size }) });
  if (!r.ok) throw new Error('upload');
  const { path, token, url } = (await r.json()) as { path: string; token: string; url: string };
  const mime = ext === 'mov' ? 'video/quicktime' : ext === 'm4v' ? 'video/mp4' : VIDEO_EXT.includes(ext) ? `video/${ext}` : ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
  const { error } = await createClient().storage.from(MEDIA_BUCKET).uploadToSignedUrl(path, token, blob, { contentType: mime });
  if (error) throw new Error('upload');
  return url;
}

export function useUploadError() {
  const t = useT();
  return (e: unknown) => {
    const m = e instanceof Error ? e.message : '';
    if (m === 'size') return t('Файл завеликий: можна до 50 МБ. Довше відео краще викласти на YouTube і вставити посилання.');
    if (m === 'type') return t('Такий файл не підходить. Фото: JPG, PNG, WebP, GIF. Відео: MP4, WebM, MOV.');
    return t('Не вдалося завантажити. Перевір інтернет і спробуй ще раз.');
  };
}

function DropZone({ accept, hint, busy, onFile }: { accept: string; hint: string; busy: boolean; onFile: (f: File) => void }) {
  const t = useT();
  const [over, setOver] = useState(false);
  return (
    <label
      className="le-drop"
      data-over={over || undefined}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f && !busy) onFile(f);
      }}
    >
      <ImageUp size={26} aria-hidden />
      <b>{busy ? t('Завантажую…') : t('Вибрати файл або перетягнути сюди')}</b>
      <span>{hint}</span>
      <input type="file" accept={accept} disabled={busy} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
    </label>
  );
}

function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string }[] }) {
  return (
    <div className="le-tabs" role="tablist">
      {items.map((x) => (
        <button key={x.id} type="button" role="tab" aria-selected={value === x.id} onClick={() => onChange(x.id)}>
          {x.label}
        </button>
      ))}
    </div>
  );
}

type Photo = { id: string; alt: string | null; author: string | null; cover: string; inline: string; landscape: boolean };

export function ImageDialog({ slug, cover, onPick, onClose }: { slug: string; cover?: boolean; onPick: (p: Picked) => void; onClose: () => void }) {
  const t = useT();
  const say = useUploadError();
  const [tab, setTab] = useState<'search' | 'file' | 'url'>('search');
  const [q, setQ] = useState('');
  const [list, setList] = useState<Photo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [url, setUrl] = useState('');

  async function search() {
    if (!q.trim()) return;
    setBusy(true);
    setErr('');
    const r = await fetch(`/api/unsplash?n=18&q=${encodeURIComponent(q.trim())}`).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setErr(t('Пошук фото зараз не відповідає. Спробуй пізніше або завантаж своє.'));
    setList(((await r.json()) as { results: Photo[] }).results.filter((x) => x.inline));
  }

  async function upload(f: File) {
    setErr('');
    if (f.type && !f.type.startsWith('image/')) return setErr(say(new Error('type')));
    setBusy(true);
    try {
      onPick({ src: await uploadMedia(slug, f), alt: '' });
    } catch (e) {
      setErr(say(e));
      setBusy(false);
    }
  }

  function byUrl() {
    const u = url.trim();
    if (!/^https:\/\/\S+$/.test(u)) return setErr(t('Потрібна адреса, що починається з https://'));
    setBusy(true);
    setErr('');
    const im = new Image();
    im.onload = () => onPick({ src: u, alt: '' });
    im.onerror = () => {
      setBusy(false);
      setErr(t('За цією адресою немає фото. Відкрий саме зображення й скопіюй його адресу.'));
    };
    im.src = u;
  }

  return (
    <Dialog title={cover ? t('Обкладинка') : t('Фото')} onClose={onClose} wide>
      <Tabs value={tab} onChange={(v) => (setTab(v), setErr(''))} items={[{ id: 'search', label: t('Знайти на Unsplash') }, { id: 'file', label: t('Зі свого пристрою') }, { id: 'url', label: t('За посиланням') }]} />
      {tab === 'search' && (
        <>
          <form
            className="le-search"
            onSubmit={(e) => {
              e.preventDefault();
              void search();
            }}
          >
            <input className="ww-input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Що на фото? Англійською знаходить більше: family dinner')} aria-label={t('Що шукати')} />
            <button type="submit" className="ww-btn ww-btn-secondary" disabled={busy || !q.trim()}>
              <Search size={16} aria-hidden /> {busy ? t('Шукаю…') : t('Знайти')}
            </button>
          </form>
          {list && !list.length && !busy && <p className="le-note">{t('Нічого не знайшлося. Спробуй простіші слова англійською.')}</p>}
          <div className="le-photos">
            {list?.map((p) => (
              <button
                key={p.id}
                type="button"
                title={p.alt ?? ''}
                onClick={() => {
                  // правило Unsplash: повідомити, що фото взяли
                  void fetch(`/api/unsplash?track=${p.id}`).catch(() => undefined);
                  onPick({ src: cover ? p.cover : p.inline, alt: `Fot. ${p.author ?? ''} / Unsplash` });
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.inline.replace('w=1400', 'w=400')} alt={p.alt ?? ''} loading="lazy" />
                <span>{p.author}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {tab === 'file' && <DropZone accept="image/jpeg,image/png,image/webp,image/gif" hint={t('JPG, PNG, WebP або GIF')} busy={busy} onFile={(f) => void upload(f)} />}
      {tab === 'url' && (
        <form
          className="le-search"
          onSubmit={(e) => {
            e.preventDefault();
            byUrl();
          }}
        >
          <input className="ww-input" autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" aria-label={t('Адреса фото')} />
          <button type="submit" className="ww-btn ww-btn-secondary" disabled={busy || !url.trim()}>{t('Додати')}</button>
        </form>
      )}
      {err && <p className="le-err" role="alert">{err}</p>}
    </Dialog>
  );
}

export function VideoDialog({ slug, initial, onPick, onClose }: { slug: string; initial?: PickedVideo; onPick: (v: PickedVideo) => void; onClose: () => void }) {
  const t = useT();
  const say = useUploadError();
  const [tab, setTab] = useState<'link' | 'file'>('link');
  const [url, setUrl] = useState(initial?.url ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function link() {
    const u = url.trim();
    setErr('');
    if (isVideoFile(u)) return onPick({ url: u, title: initial?.title ?? '' });
    const id = youtubeId(u);
    if (!id) return setErr(t('Це не схоже на посилання YouTube. Скопіюй адресу ролика з браузера або кнопкою «Поділитися».'));
    setBusy(true);
    const r = await fetch(`/api/learn/editor/video?url=${encodeURIComponent(u)}`).catch(() => null);
    setBusy(false);
    if (r?.status === 404) return setErr(t('Цей ролик недоступний або автор заборонив показувати його на інших сайтах.'));
    const d = r?.ok ? ((await r.json()) as { title: string }) : { title: '' };
    onPick({ url: `https://www.youtube.com/watch?v=${id}`, title: d.title || initial?.title || '' });
  }

  async function upload(f: File) {
    setErr('');
    if (f.type && !f.type.startsWith('video/')) return setErr(say(new Error('type')));
    setBusy(true);
    try {
      onPick({ url: await uploadMedia(slug, f), title: f.name.replace(/\.[^.]*$/, '') });
    } catch (e) {
      setErr(say(e));
      setBusy(false);
    }
  }

  return (
    <Dialog title={t('Відео')} onClose={onClose}>
      <Tabs value={tab} onChange={(v) => (setTab(v), setErr(''))} items={[{ id: 'link', label: 'YouTube' }, { id: 'file', label: t('Зі свого пристрою') }]} />
      {tab === 'link' ? (
        <form
          className="le-search"
          onSubmit={(e) => {
            e.preventDefault();
            void link();
          }}
        >
          <input className="ww-input" autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" aria-label={t('Посилання на відео')} />
          <button type="submit" className="ww-btn ww-btn-secondary" disabled={busy || !url.trim()}>{busy ? t('Перевіряю…') : t('Додати')}</button>
        </form>
      ) : (
        <DropZone accept="video/mp4,video/webm,video/quicktime" hint={t('MP4, WebM або MOV, до 50 МБ')} busy={busy} onFile={(f) => void upload(f)} />
      )}
      {err && <p className="le-err" role="alert">{err}</p>}
    </Dialog>
  );
}
