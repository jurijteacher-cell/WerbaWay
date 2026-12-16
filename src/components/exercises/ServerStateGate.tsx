'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { syncFromServer } from '@/lib/embed-server-state';

/** довше не чекаємо сервера: вправа відкривається з того, що є в цьому браузері */
const WAIT_MS = 6000;

/**
 * Вправи читають збережене з localStorage один раз, коли монтуються. Тож спершу підтягуємо
 * відповіді учня з сервера (інший пристрій / браузер), а вже тоді показуємо вправи.
 * Для гостя, викладача й «Дивитися учня» це миттєво.
 */
export function ServerStateGate({ children }: { children: ReactNode }) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    let off = false;
    const deadline = Date.now() + WAIT_MS;
    const tm = setTimeout(() => setOk(true), WAIT_MS + 200);
    void syncFromServer(deadline).finally(() => {
      if (off) return;
      clearTimeout(tm);
      setOk(true);
    });
    return () => {
      off = true;
      clearTimeout(tm);
    };
  }, []);
  if (!ok) {
    return (
      <p className="nb-note" style={{ margin: '12px 0', opacity: 0.7 }}>
        Ładuję twoje odpowiedzi…
      </p>
    );
  }
  return <>{children}</>;
}
