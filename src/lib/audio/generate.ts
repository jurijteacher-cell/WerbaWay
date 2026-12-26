import 'server-only';
import { createHash } from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { decodeWav, joinToMp3, SAMPLE_RATE, splitTurns } from './pcm';
import { clipHash, type ResolvedClip, type ResolvedFile } from './scripts';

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
const BATCH_CLIPS = 30;
const BATCH_CHARS = 2500;
/** Велика пауза між репліками: розріз припадає на її середину, тож слово не обрізається. */
const PAUSE = '<long pause> <long pause> <long pause>';

/** У пакеті лише один голос: коли їх кілька, Flash-Lite плутає, хто говорить (чоловік звучить жінкою й навпаки). */
function toBatches(clips: ResolvedClip[]): ResolvedClip[][] {
  const out: ResolvedClip[][] = [];
  for (const voice of new Set(clips.map((c) => c.voice))) {
    let cur: ResolvedClip[] = [];
    let chars = 0;
    for (const c of clips.filter((x) => x.voice === voice)) {
      if (cur.length && (cur.length === BATCH_CLIPS || chars + c.text.length > BATCH_CHARS)) {
        out.push(cur);
        cur = [];
        chars = 0;
      }
      cur.push(c);
      chars += c.text.length;
    }
    out.push(cur);
  }
  return out;
}

async function savedWav(batch: string): Promise<Buffer | null> {
  const r = await fetch(publicUrl(`batches/${batch}.wav`)!, { cache: 'no-store' });
  return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
}

export type BatchInfo = { batch: string; model: string; turns: { hash: string; text: string }[] };

/** Запис пакета (з бакета, якщо вже є: поправити нарізку можна без нового запиту до Gemini) → окремі репліки. */
async function speakBatch(clips: ResolvedClip[], model: string, lessons: string[]): Promise<Int16Array[]> {
  const turns = clips.map(({ text, voice, style }) => ({ text, voice, style }));
  const takes = clips.map((c) => c.take);
  const batch = createHash('sha1').update(JSON.stringify({ model, turns, takes, pause: PAUSE })).digest('hex').slice(0, 16);
  let wav = await savedWav(batch);
  if (!wav) {
    wav = Buffer.from(await (await callTts({ model, turns, pause: PAUSE })).arrayBuffer());
    const { error } = await storage()!.from(AUDIO_BUCKET).upload(`batches/${batch}.wav`, wav, { contentType: 'audio/wav', upsert: true });
    if (error) throw error;
  }
  // опис пакета для scripts/cut_audio.py: які репліки й у якому порядку в записі
  const info: BatchInfo = { batch, model, turns: clips.map((c) => ({ hash: clipHash(model, c), text: c.text })) };
  for (const lesson of lessons) {
    const { error } = await storage()!
      .from(AUDIO_BUCKET)
      .upload(`batches/${lesson}/${batch}.json`, JSON.stringify(info), { contentType: 'application/json', upsert: true });
    if (error) throw error;
  }
  return splitTurns(decodeWav(wav), clips.map((c) => c.text));
}

/** Описи всіх пакетів уроку, від найстарішого. */
export async function lessonBatches(lesson: string): Promise<BatchInfo[]> {
  const bucket = storage()!.from(AUDIO_BUCKET);
  const { data, error } = await bucket.list(`batches/${lesson}`, { limit: 1000, sortBy: { column: 'created_at', order: 'asc' } });
  if (error) throw error;
  return Promise.all(
    data.map(async (o) => (await fetch(publicUrl(`batches/${lesson}/${o.name}`)!, { cache: 'no-store' })).json() as Promise<BatchInfo>)
  );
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
    const clipId = (c: ResolvedClip) => clipHash(model, c);
    const uniq = [...new Map(group.flatMap((f) => f.clips).map((c) => [clipId(c), c] as const)).values()];
    const pcm = new Map<string, Int16Array>();
    // репліки з точним розрізом беремо з готових записів
    for (const batch of new Set(uniq.flatMap((c) => c.cut?.batch ?? []))) {
      const wav = await savedWav(batch);
      if (!wav) continue;
      const all = decodeWav(wav);
      for (const c of uniq) {
        if (c.cut?.batch === batch) pcm.set(clipId(c), all.subarray(Math.round(c.cut.from * SAMPLE_RATE), Math.round(c.cut.to * SAMPLE_RATE)));
      }
    }
    const lessons = [...new Set(group.map((f) => f.lessonId))];
    // репліки, вже записані попереднім _warm (він міг зупинитись на ліміті чи часі), — без нового запиту
    for (const info of (await Promise.all(lessons.map(lessonBatches))).flat().reverse()) {
      if (info.model !== model || !uniq.some((c) => !pcm.has(clipId(c)) && info.turns.some((t) => t.hash === clipId(c)))) continue;
      const wav = await savedWav(info.batch);
      if (!wav) continue;
      const parts = splitTurns(decodeWav(wav), info.turns.map((t) => t.text));
      info.turns.forEach((t, i) => pcm.has(t.hash) || pcm.set(t.hash, parts[i]));
    }
    const errors = new Map<string, string>();
    for (const batch of toBatches(uniq.filter((c) => !pcm.has(clipId(c))))) {
      if (Date.now() > deadline) break;
      try {
        const parts = await speakBatch(batch, model, lessons);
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
