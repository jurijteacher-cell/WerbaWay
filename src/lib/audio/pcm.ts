import { Mp3Encoder } from '@breezystack/lamejs';

/**
 * Склейка реплік у mp3 без ffmpeg (Vercel-функція): Gemini віддає WAV 24 кГц моно 16 біт →
 * обрізаємо тишу, вирівнюємо гучність голосів, вставляємо паузи, кодуємо один раз.
 */
export const SAMPLE_RATE = 24000;
const KBPS = 64;
/** Вікно аналізу 10 мс; поріг тиші для пошуку пауз (≈ −46 dBFS) і тихіший для обрізання країв, щоб не зрізати кінцеве ś, ć, f. */
const WIN = SAMPLE_RATE / 100;
const SILENCE = 160;
const EDGE_SILENCE = 50;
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

/** Пауза, коротша за 120 мс, — змичка всередині слова, а не межа фрази. */
const MIN_PAUSE = 12;

/**
 * Розрізати запис пакета на репліки. Самих пауз не досить: між реченнями однієї репліки вони бувають довші, ніж між
 * репліками. Тому шукаємо такий поділ фрагментів мовлення, де тривалість кожної репліки відповідає довжині її тексту,
 * а розрізи припадають на довгі паузи. Чи не потрапило слово в сусідній файл, ловить scripts/check_audio.py.
 */
export function splitTurns(pcm: Int16Array, texts: string[]): Int16Array[] {
  const n = texts.length;
  if (n === 1) return [pcm];
  const segs: { from: number; to: number }[] = [];
  for (let i = 0, k = 0; i + WIN <= pcm.length; i += WIN, k++) {
    let sum = 0;
    for (let j = i; j < i + WIN; j++) sum += pcm[j] * pcm[j];
    if (Math.sqrt(sum / WIN) <= SILENCE) continue;
    const prev = segs[segs.length - 1];
    if (prev && k - prev.to < MIN_PAUSE) prev.to = k + 1;
    else segs.push({ from: k, to: k + 1 });
  }
  const m = segs.length;
  if (m < n) throw new Error(`split: ${n} turns, only ${m} fragments`);
  const letters = texts.map((t) => t.replace(/[^\p{L}\p{N}]/gu, '').length);
  const phrases = texts.map((t) => t.split(/[.,?!;:…–—]+/).filter((x) => x.trim()).length);
  const speech = segs.map((x) => x.to - x.from);
  const total = speech.reduce((a, b) => a + b, 0);
  const BASE = 15; // коротке слово довше, ніж випливає з кількості літер
  const rate = Math.max(1, total - BASE * n) / letters.reduce((a, b) => a + b, 0);
  const cost = (turn: number, a: number, b: number) => {
    let dur = 0;
    for (let i = a; i < b; i++) dur += speech[i];
    const off = Math.log(dur / (BASE + letters[turn] * rate));
    const pause = a ? Math.min(segs[a].from - segs[a - 1].to, 250) / 100 : 0;
    return off * off * 4 + Math.max(0, b - a - phrases[turn]) * 0.5 - pause;
  };
  // best[e] — найкращий поділ перших t реплік на перші e фрагментів
  type Way = { cost: number; cuts: number[] };
  let best: (Way | null)[] = Array.from({ length: m + 1 }, (_, e) => (e ? null : { cost: 0, cuts: [] }));
  for (let t = 0; t < n; t++) {
    const next: (Way | null)[] = Array.from({ length: m + 1 }, () => null);
    for (let e = t + 1; e <= m - (n - t - 1); e++) {
      for (let a = t; a < e; a++) {
        const w = best[a];
        if (!w) continue;
        const c = w.cost + cost(t, a, e);
        if (!next[e] || c < next[e]!.cost) next[e] = { cost: c, cuts: [...w.cuts, a] };
      }
    }
    best = next;
  }
  const win = best[m]!;
  const at = win.cuts.slice(1).map((c) => Math.round((segs[c - 1].to + segs[c].from) / 2) * WIN);
  return texts.map((_, k) => pcm.subarray(k ? at[k - 1] : 0, k < at.length ? at[k] : pcm.length));
}

/** Без тиші на краях (лишаємо 80 мс до й 200 мс після мовлення), з однаковою гучністю. */
export function level(pcm: Int16Array): Int16Array {
  const rms: number[] = [];
  for (let i = 0; i + WIN <= pcm.length; i += WIN) {
    let sum = 0;
    for (let j = i; j < i + WIN; j++) sum += pcm[j] * pcm[j];
    rms.push(Math.sqrt(sum / WIN));
  }
  const first = rms.findIndex((v) => v > EDGE_SILENCE);
  if (first < 0) throw new Error('Gemini TTS: silent audio');
  let last = rms.length - 1;
  while (rms[last] <= EDGE_SILENCE) last--;
  const cut = pcm.subarray(Math.max(0, (first - 8) * WIN), Math.min(pcm.length, (last + 21) * WIN));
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
