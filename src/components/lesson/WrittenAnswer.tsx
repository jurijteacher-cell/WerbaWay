'use client';

import { useEffect, useRef, useState } from 'react';
import type { BookPage } from '@/lib/pages/pages';
import { useT } from '@/i18n/client';
import { getAccessToken } from '@/lib/embed-auth';
import { MAX_PHOTOS, composeAnswer } from '@/lib/answer-photos';
import { uploadPhoto, type UploadedPhoto } from '@/lib/image-shrink';
import { AiWritingCheck, GradeCard, type AiResult } from '@/components/exercises/AiWritingCheck';

import { isWriteTask, leadWriteTask, plainText } from '@/lib/write-task';
import { WA_EVENT, WA_HELLO_EVENT, WA_PREFIX, WA_STATE_EVENT, waLiveKey } from '@/lib/written-live';

/** текст над вправою (на її сторінці або на своїй), де є розминка-запис («Zanim przeczytasz: zapisz jedno słowo»): де вона й її текст */
/** ключ чернетки: текст над вправою, винесений на свою сторінку, лишає ключ старої спільної сторінки */
export const writingKey = (page: BookPage) => (page.lead && page.from ? page.from : page.key);

export function leadWriting(page: BookPage): { i: number; prompt: string } | null {
  if ((page.kind === 'text' && !page.lead) || page.kind === 'goal') return null;
  for (let i = 0; i < page.blocks.length; i++) {
    const b = page.blocks[i];
    const prompt = b.k === 'html' ? leadWriteTask(b.html) : null;
    if (prompt) return { i, prompt };
  }
  return null;
}

export function needsWriting(page: BookPage): boolean {
  if (page.kind !== 'text' || page.lead) return false;
  return page.blocks.some((b) => b.k === 'html' && isWriteTask(plainText(b.html)));
}

type Draft = { text: string; photos: UploadedPhoto[]; sent: string | null; ai?: AiResult | null };
const EMPTY: Draft = { text: '', photos: [], sent: null, ai: null };

/**
 * Письмова відповідь прямо в лекції: текст і/або фото зошита → викладачеві.
 * Чернетка живе в localStorage цього пристрою; надіслане лягає в embed_attempts (embed=lecture) —
 * викладач бачить його в «Усі відповіді у вправах» разом із фото.
 */
export function WrittenAnswer({ slug, pageKey, title, prompt = '' }: { slug: string; pageKey: string; title: string; prompt?: string }) {
  const t = useT();
  const store = `${WA_PREFIX}${slug}|${pageKey}`;
  const [d, setD] = useState<Draft>(EMPTY);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<'photo' | 'send' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(store);
      if (raw) setD({ ...EMPTY, ...(JSON.parse(raw) as Partial<Draft>) });
    } catch {
      /* без сховища чернетка просто не зберігається */
    }
    setReady(true);
  }, [store]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(store, JSON.stringify(d));
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent(WA_EVENT, { detail: { key: waLiveKey(slug, pageKey), d } }));
  }, [ready, store, d, slug, pageKey]);

  const composed = composeAnswer(d.text, d.photos.map((x) => x.p));
  const sent = d.sent !== null && d.sent === composed;

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setErr(null);
    setBusy('photo');
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('auth');
      const next = [...d.photos];
      for (const f of Array.from(files)) {
        if (next.length >= MAX_PHOTOS) break;
        next.push(await uploadPhoto(f, token));
      }
      setD((x) => ({ ...x, photos: next }));
    } catch {
      setErr(t('Не вдалося завантажити фото. Спробуй ще раз.'));
    } finally {
      setBusy(null);
      if (file.current) file.current.value = '';
    }
  }

  async function send() {
    if (!composed) return;
    setErr(null);
    setBusy('send');
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('auth');
      const r = await fetch('/api/embed/attempt', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
          token,
          attempts: [
            { lessonId: slug, embed: 'lecture', blockId: pageKey, itemId: `lec:${pageKey}`, itemType: 'writing', prompt: title, answer: composed, correct: null },
          ],
        }),
      });
      if (!r.ok) throw new Error(String(r.status));
      setD((x) => ({ ...x, sent: composed }));
    } catch (e) {
      const m = (e as Error).message;
      setErr(
        m === 'auth' || m === '401'
          ? t('Увійди в акаунт, щоб надіслати відповідь. Текст збережено на цьому пристрої.')
          : t('Не вдалося надіслати. Перевір інтернет і спробуй ще раз.'),
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="lp-write" aria-label={t('Письмова відповідь')} data-sent={sent || undefined}>
      <header className="lp-write-head">
        <b>{t('Письмова відповідь')}</b>
        <span>{t('Напиши тут або додай фото зошита — викладач побачить.')}</span>
      </header>
      <textarea
        className="ww-input lp-write-text"
        rows={5}
        value={d.text}
        onChange={(e) => setD((x) => ({ ...x, text: e.target.value }))}
        placeholder={t('Твоя відповідь…')}
        data-role="written-answer"
      />
      <div className="lp-write-row">
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => void addPhotos(e.target.files)} />
        <button
          type="button"
          className="ww-btn ww-btn-secondary ww-btn-sm"
          disabled={busy !== null || d.photos.length >= MAX_PHOTOS}
          onClick={() => file.current?.click()}
        >
          {busy === 'photo' ? t('Завантажую…') : t('📷 Додати фото')}
        </button>
        {d.photos.map((x, i) => (
          <span key={x.p} className="lp-write-thumb">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={x.th} alt={t('Фото {n}', { n: i + 1 })} />
            <button
              type="button"
              aria-label={t('Прибрати фото')}
              onClick={() => setD((y) => ({ ...y, photos: y.photos.filter((z) => z.p !== x.p) }))}
            >
              ×
            </button>
          </span>
        ))}
        <span className="lp-write-spacer" />
        <button type="button" className="ww-btn ww-btn-primary ww-btn-sm" disabled={!composed || sent || busy !== null} onClick={() => void send()}>
          {busy === 'send' ? t('Надсилаю…') : sent ? t('✓ Надіслано') : t('Надіслати викладачеві')}
        </button>
      </div>
      <AiWritingCheck
        lessonId={slug}
        itemKey={`lec:${pageKey}`}
        prompt={prompt || title}
        text={d.text}
        initial={d.ai ?? null}
        onResult={(ai) => setD((x) => ({ ...x, ai }))}
      />
      {sent && <p className="lp-write-note">{t('Можна виправити й надіслати ще раз.')}</p>}
      {err && <p className="lp-donebar-err">{err}</p>}
    </section>
  );
}

/**
 * Те саме поле очима викладача в «Дивитися учня»: лише показ — що учень пише просто зараз
 * (чернетка приходить наживо), фото зошита, чи надіслано, і AI-оцінка, якщо учень перевіряв.
 */
export function WrittenAnswerWatch({ slug, pageKey }: { slug: string; pageKey: string }) {
  const t = useT();
  const key = waLiveKey(slug, pageKey);
  const [d, setD] = useState<Draft | null>(null);

  useEffect(() => {
    const on = (e: Event) => {
      const x = (e as CustomEvent<{ key: string; d: Partial<Draft> | null }>).detail;
      if (!x || x.key !== key) return;
      setD(x.d ? { ...EMPTY, ...x.d } : null);
    };
    window.addEventListener(WA_STATE_EVENT, on);
    window.dispatchEvent(new CustomEvent(WA_HELLO_EVENT, { detail: { key } }));
    return () => window.removeEventListener(WA_STATE_EVENT, on);
  }, [key]);

  const composed = d ? composeAnswer(d.text, d.photos.map((x) => x.p)) : '';
  const sent = !!d && d.sent !== null && d.sent === composed;
  const words = d?.text.trim() ? d.text.trim().split(/\s+/).length : 0;
  return (
    <section className="lp-write lp-write-watch" aria-label={t('Письмова відповідь учня')} data-sent={sent || undefined}>
      <header className="lp-write-head">
        <b>{t('Письмова відповідь учня')}</b>
        <span>
          {!d || (!d.text.trim() && !d.photos.length)
            ? t('Учень ще нічого не написав. Текст з’явиться тут, щойно учень почне писати.')
            : sent
              ? t('✓ Надіслано викладачеві · {n} слів', { n: words })
              : t('Чернетка, ще не надіслано · {n} слів', { n: words })}
        </span>
      </header>
      <div className="ww-input lp-write-text lp-write-readonly" data-role="written-answer-watch">
        {d?.text.trim() ? d.text : <i>{t('Порожньо')}</i>}
      </div>
      {!!d?.photos.length && (
        <div className="lp-write-row">
          {d.photos.map((x, i) => (
            <span key={x.p} className="lp-write-thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={x.th} alt={t('Фото {n}', { n: i + 1 })} />
            </span>
          ))}
        </div>
      )}
      {d?.ai && (
        <div className="wc">
          <GradeCard g={d.ai.grade} stale={d.ai.text !== d.text.trim()} />
        </div>
      )}
    </section>
  );
}
