import 'server-only';
import { createHash } from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { decodeWav, joinToMp3, splitTurns } from './pcm';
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

/** Пакет реплік одним запитом: безкоштовний рівень Gemini рахує запити (10 на добу), а не слова. */
const BATCH_CLIPS = 20;
const BATCH_CHARS = 1800;
const BATCH_VOICES = 10;

const clipId = (c: ResolvedClip) => `${c.voice}|${c.style ?? ''}|${c.text}`;

function toBatches(clips: ResolvedClip[]): ResolvedClip[][] {
  const out: ResolvedClip[][] = [];
  let cur: ResolvedClip[] = [];
  for (const c of clips) {
    const next = [...cur, c];
    const full =
      next.length > BATCH_CLIPS ||
      next.reduce((n, x) => n + x.text.length, 0) > BATCH_CHARS ||
      new Set(next.map((x) => x.voice)).size > BATCH_VOICES;
    if (cur.length && full) {
      out.push(cur);
      cur = [c];
    } else cur = next;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Запис пакета (з бакета, якщо вже є: поправити нарізку можна без нового запиту до Gemini) → окремі репліки. */
async function speakBatch(clips: ResolvedClip[], model: string): Promise<Int16Array[]> {
  const turns = clips.map(({ text, voice, style }) => ({ text, voice, style }));
  const key = `batches/${createHash('sha1').update(JSON.stringify({ model, turns })).digest('hex').slice(0, 16)}.wav`;
  const saved = await fetch(publicUrl(key)!, { cache: 'no-store' });
  let wav: Buffer;
  if (saved.ok) wav = Buffer.from(await saved.arrayBuffer());
  else {
    wav = Buffer.from(await (await callTts({ model, turns })).arrayBuffer());
    const { error } = await storage()!.from(AUDIO_BUCKET).upload(key, wav, { contentType: 'audio/wav', upsert: true });
    if (error) throw error;
  }
  return splitTurns(decodeWav(wav), clips.map((c) => c.text));
}

/** Не більше n завдань одночасно. */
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

export type WarmResult = { made: string[]; failed: { file: string; error: string }[]; limited: boolean };

/** Озвучити файли (одна модель на всі): унікальні репліки пакетами → нарізка → mp3 кожного файлу. */
export async function generateFiles(files: ResolvedFile[], deadline: number): Promise<WarmResult> {
  const result: WarmResult = { made: [], failed: [], limited: false };
  await ensureBucket();
  for (const model of new Set(files.map((f) => f.model))) {
    const group = files.filter((f) => f.model === model);
    // однакова репліка (діалог, який на іспиті звучить двічі) озвучується один раз
    const uniq = [...new Map(group.flatMap((f) => f.clips).map((c) => [clipId(c), c] as const)).values()];
    const pcm = new Map<string, Int16Array>();
    const errors = new Map<string, string>();
    for (const batch of toBatches(uniq)) {
      if (Date.now() > deadline) break;
      try {
        const parts = await speakBatch(batch, model);
        batch.forEach((c, i) => pcm.set(clipId(c), parts[i]));
      } catch (e) {
        const error = String((e as Error).message).slice(0, 300);
        batch.forEach((c) => errors.set(clipId(c), error));
        if (DAILY_LIMIT.test(error)) {
          result.limited = true;
          break;
        }
      }
    }
    for (const f of group) {
      const error = f.clips.map((c) => errors.get(clipId(c))).find(Boolean);
      if (error) result.failed.push({ file: f.name, error });
      if (!f.clips.every((c) => pcm.has(clipId(c)))) continue;
      const mp3 = joinToMp3(
        f.clips.map((c) => pcm.get(clipId(c))!),
        f.clips.slice(1).map((c) => c.gapBefore),
        f.pad
      );
      const { error: failed } = await storage()!
        .from(AUDIO_BUCKET)
        .upload(f.key, mp3, { contentType: 'audio/mpeg', upsert: true, cacheControl: '31536000' });
      if (failed) result.failed.push({ file: f.name, error: failed.message });
      else result.made.push(f.name);
    }
  }
  return result;
}

export type AudioCheck = { expected: string; heard: string; seconds: number };

/**
 * Перевірка готових mp3: Gemini записує, що чує, — порівнюємо зі сценарієм (docs/AUDIO_SITE.md). До 20 записів одним
 * запитом; результат лежить поруч із mp3 (.check.json), тож той самий файл удруге не перевіряємо.
 */
export async function checkFiles(files: ResolvedFile[]): Promise<(AudioCheck & { file: string })[]> {
  const out: (AudioCheck & { file: string })[] = [];
  const todo: ResolvedFile[] = [];
  const checkKey = (f: ResolvedFile) => f.key.replace(/\.mp3$/, '.check.json');
  await pool(files, 10, async (f) => {
    const saved = await fetch(publicUrl(checkKey(f))!, { cache: 'no-store' });
    if (saved.ok) out.push({ file: f.name, ...((await saved.json()) as AudioCheck) });
    else todo.push(f);
  });
  for (let i = 0; i < todo.length; i += 20) {
    const part = todo.slice(i, i + 20);
    const mp3 = await pool(part, 10, async (f) => Buffer.from(await (await fetch(publicUrl(f.key)!, { cache: 'no-store' })).arrayBuffer()));
    const r = await callTts({ op: 'transcribe', audios: mp3.map((b) => b.toString('base64')), language: part[0].language });
    const { texts } = (await r.json()) as { texts: string[] };
    if (texts.length !== part.length) throw new Error(`transcribe: ${texts.length} texts for ${part.length} files`);
    await pool(part.map((f, k) => ({ f, k })), 10, async ({ f, k }) => {
      const check = { expected: f.clips.map((c) => c.text).join(' '), heard: texts[k], seconds: Math.round(mp3[k].length / 80) / 100 };
      await storage()!.from(AUDIO_BUCKET).upload(checkKey(f), JSON.stringify(check), { contentType: 'application/json', upsert: true });
      out.push({ file: f.name, ...check });
    });
  }
  return out;
}
