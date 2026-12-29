'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useLocale, useT } from '@/i18n/client';
import type { ReviewCard } from '@/lib/review';

/** Повторення на сьогодні: слова (перевернути → знаю / ще вчу) і речення, де учень помилився. */
export function ReviewDeck({ cards, doneToday, readOnly }: { cards: ReviewCard[]; doneToday: number; readOnly?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const [queue, setQueue] = useState(cards);
  const [done, setDone] = useState(0);
  const [flip, setFlip] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [missed] = useState(() => new Set<string>());
  const [failed, setFailed] = useState(false);
  const total = cards.length;
  const card = queue[0];

  async function save(key: string, ok: boolean) {
    if (readOnly) return;
    try {
      const r = await fetch('/api/review', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, ok }) });
      setFailed(!r.ok);
    } catch {
      setFailed(true);
    }
  }
  function step(keep: boolean, wait = 280) {
    setLeaving(true);
    setTimeout(() => {
      setQueue((q) => (keep ? [...q.slice(1), q[0]] : q.slice(1)));
      if (!keep) setDone((n) => n + 1);
      setFlip(false);
      setPicked(null);
      setLeaving(false);
    }, wait);
  }
  function answer(ok: boolean) {
    if (!card || leaving) return;
    // слово, яке сьогодні вже було «ще вчу», лишається на завтра: друга відповідь лише прибирає його з черги
    if (!missed.has(card.key)) void save(card.key, ok);
    if (!ok) missed.add(card.key);
    step(!ok && queue.length > 1);
  }
  function choose(i: number) {
    if (card?.kind !== 'mistake' || leaving || picked === card.right) return;
    setPicked(i);
    const ok = i === card.right;
    if (!missed.has(card.key)) void save(card.key, ok);
    if (ok) step(false, 900);
    else missed.add(card.key);
  }

  return (
    <section className="sd-card sd-review" aria-labelledby="sd-review-h">
      <div className="sd-row">
        <h2 id="sd-review-h" className="sd-h2">
          {t('Повторення на сьогодні')}
        </h2>
        {total > 0 && (
          <span className="sd-muted">
            {done}/{total}
          </span>
        )}
      </div>
      {total > 0 && (
        <div aria-hidden="true" className="sd-segs">
          {cards.map((c, i) => (
            <span key={c.key} className={i < done ? 'is-on' : undefined} />
          ))}
        </div>
      )}
      {card?.kind === 'word' && (
        <>
          <div className={`sd-flipbox${leaving ? ' is-leaving' : ''}`} key={`${card.key}-${done}-${queue.length}`}>
            <button type="button" className={`sd-flip${flip ? ' is-flipped' : ''}`} onClick={() => setFlip((f) => !f)} aria-label={flip ? card.tr : `${card.term}. ${t('Перевернути')}`}>
              <span className="sd-face">
                <span className="sd-pl sd-term">{card.term}</span>
                <span className="sd-muted">{card.from}</span>
              </span>
              <span className="sd-face is-back">
                <span className="sd-tr">{card.tr}</span>
                {card.ex && <span className="sd-pl sd-ex">{card.ex}</span>}
              </span>
            </button>
          </div>
          <div className="sd-actions">
            {flip ? (
              <button type="button" className="sd-btn is-quiet" onClick={() => answer(false)}>
                {t('Ще вчу')}
              </button>
            ) : (
              <button type="button" className="sd-btn is-quiet" onClick={() => setFlip(true)}>
                {t('Перевернути')}
              </button>
            )}
            <button type="button" className="sd-btn" onClick={() => answer(true)}>
              {t('Знаю')}
            </button>
          </div>
        </>
      )}
      {card?.kind === 'mistake' && (
        <>
          <div className={`sd-mistake${leaving && picked == null ? ' is-leaving' : ''}`} key={card.key}>
            <span className="sd-muted">
              {t('Твоя помилка: {date}', { date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'Europe/Warsaw' }).format(new Date(card.date)) })}
            </span>
            <span className="sd-pl sd-sentence">
              {picked === card.right ? card.prompt.replace('…', card.options[card.right]) : card.prompt}
            </span>
          </div>
          <div className="sd-actions">
            {card.options.map((o, i) => (
              <button
                key={o}
                type="button"
                className={`sd-btn is-quiet sd-pl${picked === i ? (i === card.right ? ' is-right' : ' is-wrong') : ''}`}
                onClick={() => choose(i)}
              >
                {o}
              </button>
            ))}
          </div>
        </>
      )}
      {!card && (
        <div className="sd-finish">
          {(total > 0 || doneToday > 0) && (
            <span className="sd-check" aria-hidden="true">
              <i />
              <i />
              <svg width="72" height="72" viewBox="0 0 72 72">
                <circle cx="36" cy="36" r="31" />
                <path d="M24 37l8.5 8.5L49 28" />
              </svg>
            </span>
          )}
          <strong>{total > 0 || doneToday > 0 ? t('На сьогодні все') : t('Поки нічого повторювати')}</strong>
          <span className="sd-muted">
            {total > 0 || doneToday > 0 ? t('Нові картки з’являться завтра.') : t('Слова й помилки з’являться тут після першого уроку.')}
          </span>
          {(total > 0 || doneToday > 0) && (
            <Link href="/words" className="sd-btn is-quiet">
              {t('Ще потренувати слова')}
            </Link>
          )}
        </div>
      )}
      {failed && <p className="sd-fail">{t('Не вдалося зберегти відповідь. Перевір інтернет.')}</p>}
    </section>
  );
}
