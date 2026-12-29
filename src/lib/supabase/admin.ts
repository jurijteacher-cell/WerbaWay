import 'server-only';
import { createClient } from '@supabase/supabase-js';

/**
 * Службовий клієнт (service role) — обходить RLS. Лише на сервері й лише після перевірки, хто робить запит
 * (викладач; для картки слова в чаті — сам учень, src/lib/word-chat.ts). Email учня лежить у auth.users,
 * а не в profiles.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    // інакше Next кешує відповіді й віддає старе: перелік записів у Storage не бачив нових файлів (26.12.2026)
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  });
}
