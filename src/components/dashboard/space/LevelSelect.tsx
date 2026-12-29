'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useT } from '@/i18n/client';
import { LEVELS } from '@/lib/levels';

/** Викладач: рівень учня вручну або «рахує сайт» */
export function LevelSelect({ studentId, value }: { studentId: string; value: string }) {
  const t = useT();
  const router = useRouter();
  const [val, setVal] = useState(value);
  const [fail, setFail] = useState(false);
  async function save(level: string) {
    const before = val;
    setVal(level);
    setFail(false);
    try {
      const r = await fetch('/api/teacher/student-level', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ studentId, level: level || null }) });
      if (!r.ok) throw new Error();
      router.refresh();
    } catch {
      setVal(before);
      setFail(true);
    }
  }
  return (
    <label className="flex items-center gap-2 text-sm text-paper-muted">
      {fail ? <span className="text-incorrect">{t('Не збережено')}</span> : t('Рівень учня')}
      <select value={val} onChange={(e) => void save(e.target.value)}>
        <option value="">{t('рахує сайт')}</option>
        {LEVELS.map((l) => (
          <option key={l} value={l}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
