'use client';


import { useT } from '@/i18n/client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ShareGuest } from '@/app/api/learn/share/route';
import { LiveBadge } from '@/components/live/LiveBadge';
import { useLiveStatuses } from '@/components/live/useLiveStatuses';
import { guestTopic } from '@/lib/live/protocol';
import { guestLabel } from '@/lib/guest';
import { createClient } from '@/lib/supabase/client';
import { relayDock } from '@/lib/board/dock-send';
import type { ChatRow } from '@/lib/dock/protocol';
import { relDay } from '@/lib/students';

type Student = { id: string; name: string; lesson: boolean; viaCourse: boolean; done: boolean };
type Tab = 'student' | 'link';

/**
 * «Поділитися» лекцією (лише викладач):
 *  • учню — лекція одразу з'являється в його «Курсі» (student_access, kind=lesson),
 *    а в чат приходить картка з кнопкою «Перейти до лекції»;
 *  • за посиланням — /s/<токен>, відкривається без входу й реєстрації.
 */
export function ShareButton({ slug, title, compact }: { slug: string; title: string; compact?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={compact ? 'ww-share-fab' : 'ww-btn ww-btn-secondary ww-btn-sm'}
        aria-label={t('Поділитися лекцією «{title}»', { title })}
        title={t("Поділитися")}
      >
        <ShareIcon />
        {!compact && <span>{t("Поділитися")}</span>}
      </button>
      {open && createPortal(<ShareDialog slug={slug} title={title} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function ShareDialog({ slug, title, onClose }: { slug: string; title: string; onClose: () => void }) {
  const t = useT();
  const [tab, setTab] = useState<Tab>('student');
  const [data, setData] = useState<{ link: { url: string; opens: number } | null; students: Student[]; guests: ShareGuest[] } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/learn/share?slug=${encodeURIComponent(slug)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => alive && setData(d))
      .catch(() => alive && setErr(t("Не вдалося завантажити учнів. Оновіть сторінку й спробуйте ще раз.")));
    return () => {
      alive = false;
    };
  }, [slug]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    boxRef.current?.querySelector<HTMLElement>('input, button')?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const url = data?.link && typeof window !== 'undefined' ? `${window.location.origin}${data.link.url}` : '';
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (data?.students ?? []).filter((s) => !n || s.name.toLowerCase().includes(n));
  }, [data, q]);

  async function toggle(s: Student) {
    setBusy(s.id);
    setErr(null);
    const on = !s.lesson;
    const r = await fetch('/api/learn/share', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug, studentId: s.id, on }),
    }).catch(() => null);
    setBusy(null);
    if (!r?.ok) return setErr(t("Не вдалося зберегти. Спробуйте ще раз."));
    setData((d) => d && { ...d, students: d.students.map((x) => (x.id === s.id ? { ...x, lesson: on } : x)) });
    const j = (await r.json().catch(() => ({}))) as { chat?: ChatRow | null; removed?: string[] };
    if (on && !j.chat) return setErr(t("Лекцію відкрито, але повідомлення в чат не надіслалося."));
    const supabase = createClient();
    if (j.chat) relayDock(supabase, s.id, { k: 'chat', m: j.chat });
    for (const id of j.removed ?? []) relayDock(supabase, s.id, { k: 'chat-del', id });
  }

  async function linkAction(action: 'create' | 'revoke') {
    setLinkBusy(true);
    setErr(null);
    const r = await fetch('/api/learn/share', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug, link: action }),
    }).catch(() => null);
    setLinkBusy(false);
    if (!r?.ok) return setErr(t("Не вдалося змінити посилання. Спробуйте ще раз."));
    const d = (await r.json()) as { link: { url: string; opens: number } | null };
    setData((x) => x && { ...x, link: d.link });
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const i = boxRef.current?.querySelector<HTMLInputElement>('#ww-share-url');
      i?.select();
      document.execCommand('copy');
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="ww-modal" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={boxRef} className="ww-modal-box" role="dialog" aria-modal="true" aria-labelledby="ww-share-title">
        <div className="flex items-start justify-between gap-4 border-b border-ink-line px-5 pb-3 pt-4">
          <div className="min-w-0">
            <h2 id="ww-share-title" className="font-display text-xl text-paper">
              {t("Поділитися лекцією")}
            </h2>
            <p className="truncate text-sm text-paper-muted">{title}</p>
          </div>
          <button type="button" onClick={onClose} className="ww-btn ww-btn-ghost ww-btn-sm" aria-label={t("Закрити")}>
            ✕
          </button>
        </div>

        <div className="flex gap-1 px-5 pt-3" role="tablist">
          {(
            [
              ['student', t("Учню")],
              ['link', t("За посиланням")],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                tab === k ? 'bg-paper text-ink-raised' : 'text-paper-muted hover:bg-ink-soft'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'student' ? (
          <div className="px-5 pb-5 pt-3">
            <p className="mb-3 text-sm text-paper-muted">{t("Лекція одразу з’явиться в «Курсі» учня, а в чат йому прийде повідомлення з кнопкою.")}</p>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Знайти учня")}
              className="ww-input mb-3 placeholder:text-paper-muted"
            />
            <div className="max-h-[46vh] overflow-y-auto pr-1">
              {!data && !err && <p className="py-6 text-center text-sm text-paper-muted">{t("Завантажую учнів…")}</p>}
              {data && list.length === 0 && (
                <p className="py-6 text-center text-sm text-paper-muted">
                  {data.students.length ? t("Нікого не знайдено.") : t("Ще немає учнів з акаунтом. Надішліть посилання.")}
                </p>
              )}
              <ul className="space-y-1">
                {list.map((s) => {
                  return (
                    <li key={s.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-ink-soft">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-paper">{s.name}</span>
                        <span className="block text-xs text-paper-muted">
                          {s.done ? t("пройдено разом") : s.viaCourse ? t("відкрито через курс") : s.lesson ? t("відкрито") : t("ще не відкрито")}
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={busy === s.id}
                        onClick={() => void toggle(s)}
                        className={`ww-btn ww-btn-sm ${s.lesson ? 'ww-btn-success' : 'ww-btn-primary'}`}
                      >
                        {busy === s.id ? '…' : s.lesson ? t("✓ Задано") : t("Задати")}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        ) : (
          <div className="px-5 pb-5 pt-3">
            <p className="mb-3 text-sm text-paper-muted">
              {t("Будь-хто з цим посиланням відкриє лекцію й домашку без входу та реєстрації. Відповіді у вправах збережуться, лише якщо учень увійде в акаунт.")}
            </p>
            {!data ? (
              <p className="py-4 text-center text-sm text-paper-muted">{t("Завантажую…")}</p>
            ) : !data.link ? (
              <button type="button" disabled={linkBusy} onClick={() => void linkAction('create')} className="ww-btn ww-btn-primary">
                {linkBusy ? t("Створюю…") : t("Створити посилання")}
              </button>
            ) : (
              <>
                <div className="flex gap-2">
                  <input
                    id="ww-share-url"
                    readOnly
                    value={url}
                    onFocus={(e) => e.currentTarget.select()}
                    className="ww-input min-w-0 flex-1 bg-ink-soft"
                  />
                  <button type="button" onClick={() => void copy()} className="ww-btn ww-btn-primary ww-btn-sm">
                    {copied ? t("Скопійовано ✓") : t("Копіювати")}
                  </button>
                </div>
                <p className="mt-2 text-xs text-paper-muted">
                  {data.link.opens ? t('Відкрили {n} раз(и)', { n: data.link.opens }) : t("Ще ніхто не відкривав")}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={url} target="_blank" rel="noreferrer" className="ww-btn ww-btn-ghost ww-btn-sm">
                    {t("Відкрити як гість")}
                  </a>
                  {typeof navigator !== 'undefined' && 'share' in navigator && (
                    <button
                      type="button"
                      className="ww-btn ww-btn-ghost ww-btn-sm"
                      onClick={() => void navigator.share({ title, url }).catch(() => {})}
                    >
                      {t("Надіслати…")}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={linkBusy}
                    onClick={() => void linkAction('revoke')}
                    className="ww-btn ww-btn-danger ww-btn-sm ml-auto"
                    title={t("Старе посилання перестане відкриватися")}
                  >
                    {t("Вимкнути посилання")}
                  </button>
                </div>
              </>
            )}
            {data && <Guests list={data.guests ?? []} />}
          </div>
        )}
        {err && <p className="px-5 pb-4 text-sm text-incorrect">{err}</p>}
      </div>
    </div>
  );
}

/**
 * Хто відкривав це посилання — по браузерах (кука ww_vid). Хто зараз у лекції, того
 * можна дивитися наживо, як учня з акаунтом. Після реєстрації поряд з'являється ім'я акаунта.
 */
function Guests({ list }: { list: ShareGuest[] }) {
  const t = useT();
  const topics = useMemo(() => list.map((g) => guestTopic(g.vid)), [list]);
  const live = useLiveStatuses(topics);

  return (
    <div className="mt-4 border-t border-dashed border-ink-line pt-3">
      <p className="mb-2 text-sm font-medium text-paper">{t("Хто відкривав")}</p>
      {!list.length ? (
        <p className="text-xs text-paper-muted">{t("Ще ніхто не відкривав це посилання.")}</p>
      ) : (
        <ul className="max-h-[32vh] space-y-1 overflow-y-auto pr-1">
          {list.map((g) => {
            const mins = Math.round(g.seconds / 60);
            const facts = [
              g.ua,
              relDay(g.lastAt),
              g.opens > 1 ? t('{n} заходи', { n: g.opens }) : null,
              mins >= 1 ? t('{n} хв у лекції', { n: mins }) : null,
              g.attempts ? t('{n} відповідей', { n: g.attempts }) : null,
              g.accuracy == null ? null : `${g.accuracy}%`,
            ].filter(Boolean);
            return (
              <li key={g.vid} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-2 py-1.5 hover:bg-ink-soft">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-paper">
                    {guestLabel(g.num)}
                    {g.claimedName && <span className="text-paper-muted"> → {g.claimedName}</span>}
                  </span>
                  <span className="block truncate text-xs text-paper-muted">{facts.join(' · ')}</span>
                </span>
                <LiveBadge watchHref={`/teacher/guests/${g.vid}/watch`} status={live[guestTopic(g.vid)]} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function ShareIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
    </svg>
  );
}
