import { Mp3Encoder } from '@breezystack/lamejs';

/**
 * Склейка реплік у mp3 без ffmpeg (Vercel-функція): Gemini віддає WAV 24 кГц моно 16 біт →
 * обрізаємо тишу, вирівнюємо гучність голосів, вставляємо паузи, кодуємо один раз.
 */
export const SAMPLE_RATE = 24000;
const KBPS = 64;
/** Вікно аналізу 10 мс і поріг тиші (≈ −46 dBFS). */
const WIN = SAMPLE_RATE / 100;
const SILENCE = 160;
/** Цільова гучність мовлення (RMS, ≈ −20 dBFS) і стеля піків. */
const TARGET_RMS = 3300;
const PEAK = 30000;

export function decodeWav(b: Buffer): Int16Array {
  if (b.toString('latin1', 0, 4) !== 'RIFF') throw new Error('Gemini TTS: not a WAV');
  let data: Buffer | null = null;
  for (let i = 12; i + 8 <= b.length; ) {
    const id = b.toString('latin1', i, i + 4);
    // потоковий WAV може мати довжину 0xFFFFFFFF — тоді беремо до кінця файлу
    const size = Math.min(b.readUInt32LE(i + 4), b.length - i - 8);
    if (id === 'fmt ') {
      const [format, channels, rate, bits] = [b.readUInt16LE(i + 8), b.readUInt16LE(i + 10), b.readUInt32LE(i + 12), b.readUInt16LE(i + 22)];
      if ((format !== 1 && format !== 0xfffe) || channels !== 1 || rate !== SAMPLE_RATE || bits !== 16) {
        throw new Error(`Gemini TTS: unexpected WAV ${format}/${channels}ch/${rate}/${bits}bit`);
      }
    } else if (id === 'data') {
      data = b.subarray(i + 8, i + 8 + size);
      break;
    }
    i += 8 + size + (size & 1);
  }
  if (!data) throw new Error('Gemini TTS: WAV without data');
  const out = new Int16Array(data.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = data.readInt16LE(i * 2);
  return out;
}

/**
 * Розрізати запис пакета на репліки за найдовшими паузами. Між репліками просимо довгу паузу, тож вона має бути
 * помітно довша за паузи всередині реплік; якщо ні — помилка, а не навмання зсунуті файли.
 */
export function splitTurns(pcm: Int16Array, count: number): Int16Array[] {
  if (count === 1) return [pcm];
  const quiet: boolean[] = [];
  for (let i = 0; i + WIN <= pcm.length; i += WIN) {
    let sum = 0;
    for (let j = i; j < i + WIN; j++) sum += pcm[j] * pcm[j];
    quiet.push(Math.sqrt(sum / WIN) <= SILENCE);
  }
  const first = quiet.indexOf(false);
  const last = quiet.lastIndexOf(false);
  const runs: { from: number; len: number }[] = [];
  for (let i = first, from = -1; i <= last; i++) {
    if (quiet[i] && from < 0) from = i;
    if (!quiet[i] && from >= 0) {
      runs.push({ from, len: i - from });
      from = -1;
    }
  }
  runs.sort((a, b) => b.len - a.len);
  const cuts = runs.slice(0, count - 1);
  const shortest = cuts[cuts.length - 1]?.len ?? 0;
  const inner = runs[cuts.length]?.len ?? 0;
  if (cuts.length < count - 1 || shortest < 30 || shortest < inner * 1.25) {
    throw new Error(`split: ${count} turns, pauses (x10 ms) ${runs.slice(0, count + 3).map((r) => r.len).join(',')}`);
  }
  const at = cuts.map((r) => (r.from + Math.round(r.len / 2)) * WIN).sort((a, b) => a - b);
  return Array.from({ length: count }, (_, k) => pcm.subarray(k ? at[k - 1] : 0, k < at.length ? at[k] : pcm.length));
}

/** Без тиші на краях (лишаємо 60 мс до й 150 мс після мовлення), з однаковою гучністю. */
export function level(pcm: Int16Array): Int16Array {
  const rms: number[] = [];
  for (let i = 0; i + WIN <= pcm.length; i += WIN) {
    let sum = 0;
    for (let j = i; j < i + WIN; j++) sum += pcm[j] * pcm[j];
    rms.push(Math.sqrt(sum / WIN));
  }
  const first = rms.findIndex((v) => v > SILENCE);
  if (first < 0) throw new Error('Gemini TTS: silent audio');
  let last = rms.length - 1;
  while (rms[last] <= SILENCE) last--;
  const cut = pcm.subarray(Math.max(0, (first - 6) * WIN), Math.min(pcm.length, (last + 16) * WIN));
  const voiced = rms.filter((v) => v > SILENCE * 2);
  const loud = voiced.length ? Math.sqrt(voiced.reduce((s, v) => s + v * v, 0) / voiced.length) : TARGET_RMS;
  let peak = 1;
  for (let i = 0; i < cut.length; i++) peak = Math.max(peak, Math.abs(cut[i]));
  const gain = Math.min(TARGET_RMS / loud, PEAK / peak, 8);
  return Int16Array.from(cut, (v) => Math.round(v * gain));
}

export function joinToMp3(clips: Int16Array[], gaps: number[], pad: [number, number]): Buffer {
  const silence = (sec: number) => new Int16Array(Math.max(0, Math.round(sec * SAMPLE_RATE)));
  const parts: Int16Array[] = [silence(pad[0])];
  clips.forEach((clip, k) => {
    if (k > 0) parts.push(silence(gaps[k - 1] ?? 0));
    parts.push(level(clip));
  });
  parts.push(silence(pad[1]));
  const pcm = new Int16Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    pcm.set(p, at);
    at += p.length;
  }
  const encoder = new Mp3Encoder(1, SAMPLE_RATE, KBPS);
  const out: Uint8Array[] = [];
  for (let i = 0; i < pcm.length; i += 1152) out.push(new Uint8Array(encoder.encodeBuffer(pcm.subarray(i, i + 1152))));
  out.push(new Uint8Array(encoder.flush()));
  return Buffer.concat(out);
}
