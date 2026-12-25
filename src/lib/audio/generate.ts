import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { decodeWav, joinToMp3 } from './pcm';
import type { ResolvedClip, ResolvedFile } from './scripts';

export const AUDIO_BUCKET = 'audio';

/** Ключ шукаємо за кількома звичними назвами — і за будь-якою змінною, що підходить під шаблон. */
export function envKey(names: string[], pattern: RegExp): string | null {
  for (const n of names) {
    const v = process.env[n];
    if (v && v.trim()) return v.trim();
  }
  const k = Object.keys(process.env).find((n) => pattern.test(n) && process.env[n]?.trim());
  return k ? process.env[k]!.trim() : null;
}

export const DAILY_LIMIT = /requests per day|daily limit/i;

/**
 * Edge Function `tts` у Supabase (supabase/functions/tts): ключ Gemini лежить у секретах Supabase,
 * на Vercel його немає. 429 і збої Gemini — повтор із паузою.
 */
async function callTts(body: Record<string, unknown>): Promise<Response> {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error('Supabase service role is not configured');
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`${base}/functions/v1/tts`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    if (r.ok) return r;
    const text = (await r.text()).slice(0, 300);
    // денний ліміт за хвилину не минеться: одразу помилка, щоб учень не чекав на кнопку 🔊
    if (DAILY_LIMIT.test(text)) throw new Error(`Gemini TTS: daily limit reached. ${text}`);
    if ((r.status !== 429 && r.status < 500) || attempt === 3) throw new Error(`TTS ${r.status}: ${text}`);
    await new Promise((res) => setTimeout(res, (r.status === 429 ? 8000 : 1500) * (attempt + 1)));
  }
}

async function speak(c: ResolvedClip, model: string, language?: string): Promise<Int16Array> {
  const r = await callTts({ model, voice: c.voice, text: c.text, style: c.style, language });
  return decodeWav(Buffer.from(await r.arrayBuffer()));
}

/** Не більше n запитів одночасно (ліміт запитів на хвилину в Gemini). */
export async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
}

export function storage() {
  const admin = createAdminClient();
  if (!admin) return null;
  return admin.storage;
}

export function publicUrl(key: string): string | null {
  const st = storage();
  if (!st) return null;
  return st.from(AUDIO_BUCKET).getPublicUrl(key).data.publicUrl;
}

export async function exists(key: string): Promise<boolean> {
  const url = publicUrl(key);
  if (!url) return false;
  const r = await fetch(url, { method: 'HEAD', cache: 'no-store' });
  return r.ok;
}

async function ensureBucket() {
  const st = storage();
  if (!st) throw new Error('Supabase service role is not configured');
  const { data } = await st.getBucket(AUDIO_BUCKET);
  if (!data) {
    const { error } = await st.createBucket(AUDIO_BUCKET, { public: true });
    if (error && !/exist/i.test(error.message)) throw error;
  }
}

const inflight = new Map<string, Promise<string>>();

/** Згенерувати (якщо ще нема) і повернути публічну адресу mp3. */
export function ensureAudio(f: ResolvedFile): Promise<string> {
  const { key } = f;
  const running = inflight.get(key);
  if (running) return running;
  const job = (async () => {
    if (await exists(key)) return publicUrl(key)!;
    // однакова репліка (діалог, який на іспиті звучить двічі) озвучується один раз — звучить ідентично й коштує вдвічі менше
    const id = (c: ResolvedClip) => `${c.voice}|${c.style ?? ''}|${c.text}`;
    const uniq = [...new Map(f.clips.map((c) => [id(c), c] as const)).values()];
    const done = await pool(uniq, 3, (c) => speak(c, f.model, f.language));
    const byKey = new Map(uniq.map((c, i) => [id(c), done[i]] as const));
    const mp3 = joinToMp3(
      f.clips.map((c) => byKey.get(id(c))!),
      f.clips.slice(1).map((c) => c.gapBefore),
      f.pad
    );
    await ensureBucket();
    const { error } = await storage()!
      .from(AUDIO_BUCKET)
      .upload(key, mp3, { contentType: 'audio/mpeg', upsert: true, cacheControl: '31536000' });
    if (error) throw error;
    return publicUrl(key)!;
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

export type AudioCheck = { expected: string; heard: string; seconds: number };

/**
 * Перевірка готового mp3: Gemini записує, що чує, — порівнюємо зі сценарієм (docs/AUDIO_SITE.md).
 * Результат лежить поруч із mp3 (.check.json), тож за один файл платимо один раз.
 */
export async function checkAudio(f: ResolvedFile): Promise<AudioCheck> {
  const url = publicUrl(f.key);
  if (!url) throw new Error('Supabase service role is not configured');
  const checkKey = f.key.replace(/\.mp3$/, '.check.json');
  const saved = await fetch(publicUrl(checkKey)!, { cache: 'no-store' });
  if (saved.ok) return (await saved.json()) as AudioCheck;
  const mp3 = Buffer.from(await (await fetch(url, { cache: 'no-store' })).arrayBuffer());
  const r = await callTts({ op: 'transcribe', audio: mp3.toString('base64'), language: f.language });
  const { text } = (await r.json()) as { text: string };
  const check = { expected: f.clips.map((c) => c.text).join(' '), heard: text, seconds: Math.round(mp3.length / 80) / 100 };
  const { error } = await storage()!
    .from(AUDIO_BUCKET)
    .upload(checkKey, JSON.stringify(check), { contentType: 'application/json', upsert: true });
  if (error) throw error;
  return check;
}
