'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useT } from '@/i18n/client';

/** Усі вправи домашки зроблено, лишилося позначити її виконаною — прямо з дашборда */
export function HandIn({ slug }: { slug: string }) {
  const t = useT();
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'busy' | 'fail'>('idle');
  async function send() {
    setState('busy');
    try {
      const r = await fetch('/api/learn/hw-done', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug }) });
      if (!r.ok) throw new Error();
      router.refresh();
    } catch {
      setState('fail');
    }
  }
  return (
    <button type="button" className="sd-btn is-small" disabled={state === 'busy'} onClick={() => void send()}>
      {state === 'fail' ? t('Спробувати ще раз') : t('Здати')}
    </button>
  );
}
