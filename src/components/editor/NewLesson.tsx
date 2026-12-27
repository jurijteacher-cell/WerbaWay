'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useT } from '@/i18n/client';

type Course = { code: string; title: string; level: string; next: number };

/** Назва, курс, рівень — і відкривається редактор із готовими розділами */
export function NewLesson({ courses, initial }: { courses: Course[]; initial?: string }) {
  const t = useT();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [course, setCourse] = useState(courses.some((c) => c.code === initial) ? initial! : '');
  const [name, setName] = useState('');
  const [level, setLevel] = useState(courses.find((c) => c.code === initial)?.level ?? 'A1');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const cur = courses.find((c) => c.code === course);
  const ready = title.trim() && course && (course !== 'new' || name.trim());

  async function go() {
    setBusy(true);
    setErr('');
    const r = await fetch('/api/learn/editor', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'create', title, level, module: course, moduleTitle: course === 'new' ? name : cur?.title, number: cur?.next ?? 1 }),
    }).catch(() => null);
    if (!r?.ok) {
      setBusy(false);
      return setErr(t('Не вдалося. Спробуй ще раз.'));
    }
    router.push(`/teacher/editor/${((await r.json()) as { slug: string }).slug}`);
  }

  return (
    <form
      className="flex flex-col gap-5 rounded-2xl border border-ink-line bg-ink-raised p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !busy) void go();
      }}
    >
      <label className="ww-field">
        <span>{t('Назва лекції')}</span>
        <input autoFocus value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} placeholder="W restauracji" />
      </label>
      <label className="ww-field">
        <span>{t('Курс')}</span>
        <select
          value={course}
          onChange={(e) => {
            setCourse(e.target.value);
            const l = courses.find((c) => c.code === e.target.value)?.level;
            if (l) setLevel(l);
          }}
        >
          <option value="" disabled>{t('Вибери курс')}</option>
          <option value="new">{t('＋ Новий курс')}</option>
          {courses.map((c) => <option key={c.code} value={c.code}>{c.title}</option>)}
        </select>
      </label>
      {course === 'new' && (
        <label className="ww-field">
          <span>{t('Назва нового курсу')}</span>
          <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
      )}
      <label className="ww-field">
        <span>{t('Рівень')}</span>
        <select value={level} onChange={(e) => setLevel(e.target.value)}>
          {['A0', 'A1', 'A2', 'B1', 'B2'].map((l) => <option key={l}>{l}</option>)}
        </select>
      </label>
      {err && <p role="alert" className="text-sm text-[color:var(--ww-no)]">{err}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="ww-btn ww-btn-primary" disabled={!ready || busy}>{busy ? t('Створюю…') : t('Створити')}</button>
        <Link href="/learn" className="ww-btn ww-btn-ghost">{t('Скасувати')}</Link>
      </div>
    </form>
  );
}
