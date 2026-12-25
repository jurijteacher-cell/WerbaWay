import 'server-only';
import { createHash } from 'crypto';
import { existsSync, readdirSync, readFileSync } from 'fs';
import path from 'path';
import cutsAudio from '@/content/audio-cuts.json';
import readyAudio from '@/content/audio-ready.json';

/**
 * Сценарії озвучення лежать у src/content/audio/<lesson_id>.json (docs/AUDIO_SITE.md).
 * Кожен файл описує mp3, які сайт сам генерує в Gemini TTS при першому запиті
 * /audio/<file>.mp3 (якщо такого файлу немає в public/audio/).
 */

export type AudioLine = {
  /** Ім'я персонажа з `voices` (або прямо голос Gemini). */
  who: string;
  /** Текст, як у транскрипті на TEACHER. */
  text: string;
  /** Текст для TTS, якщо відрізняється (числа словами, скорочення фонетично). «[angry] …» на початку = манера, вголос не читається. */
  say?: string;
  /** Манера англійською: "angry", "warm, slow". */
  style?: string;
  /** Пауза перед реплікою, с (інакше — `gap` файлу). */
  gap?: number;
};

export type AudioFileSpec = {
  /** Пауза між репліками, с. Типово 0,45. */
  gap?: number;
  model?: string;
  /** Дубль: збільшити на 1, щоб переозвучити невдалий файл без зміни тексту. */
  take?: number;
  /** Мова озвучення (ISO 639-1, напр. "pl"): одне слово без підказки модель може прочитати з акцентом. */
  language?: string;
  lines: AudioLine[];
};

export type AudioScript = {
  lesson_id: string;
  model?: string;
  /** Тиша до й після файлу, с: [на початку, у кінці]. Типово [0.25, 0.4]: браузер «з'їдає» перші мілісекунди. */
  pad?: [number, number];
  /** Мова для всіх файлів сценарію (див. AudioFileSpec.language). */
  language?: string;
  voices: Record<string, string>;
  files: Record<string, AudioFileSpec>;
};

/** Де в записі пакета лежить репліка: секунди від і до. */
export type Cut = { batch: string; from: number; to: number };
export type ResolvedClip = { voice: string; text: string; style?: string; gapBefore: number; take?: number; cut?: Cut };
export type ResolvedFile = {
  name: string;
  lessonId: string;
  model: string;
  language?: string;
  clips: ResolvedClip[];
  chars: number;
  /** Ключ у бакеті `audio`: зміна тексту, голосу чи дубля → новий файл. */
  key: string;
  /** Запис зроблено до переходу на Gemini (src/content/audio-ready.json). */
  readyBefore: boolean;
  pad: [number, number];
};

export const DEFAULT_MODEL = 'gemini-3.8-flash-lite-tts';
const DEFAULT_GAP = 0.45;
const DEFAULT_PAD: [number, number] = [0.25, 0.4];
export const MAX_CHARS_PER_FILE = 8000;

const ROOT = path.join(process.cwd(), 'src/content/audio');

export function loadScripts(): AudioScript[] {
  if (!existsSync(ROOT)) return [];
  return readdirSync(ROOT)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(path.join(ROOT, f), 'utf8')) as AudioScript);
}

/** Одне слово без підказки модель може прочитати з чужим акцентом — тому мову називаємо в манері. */
const LANGUAGE_STYLE: Record<string, string> = {
  pl: 'native Polish speaker, clear standard Polish',
  ka: 'native Georgian speaker, clear standard Georgian',
  uk: 'native Ukrainian speaker, clear standard Ukrainian',
  en: 'native English speaker, clear standard English',
};

const sha = (v: unknown) => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 10);

/**
 * Записи, готові до переходу на Gemini (25.12.2026): файл → ключ у бакеті й хеш реплік.
 * Поки репліки не змінились, віддаємо готовий запис; змінились — озвучуємо заново.
 */
const READY = readyAudio as Record<string, { key: string; lines: string }>;

/**
 * Точні розрізи пакетів, знайдені розпізнаванням мовлення (scripts/cut_audio.py): репліка → місце в записі.
 * Є розріз — беремо його й не питаємо Gemini; ключ файлу змінюється разом із розрізом.
 */
const CUTS = cutsAudio as Record<string, Cut>;

export const clipHash = (model: string, c: Pick<ResolvedClip, 'voice' | 'style' | 'text' | 'take'>) =>
  sha([model, c.voice, c.style ?? '', c.text, c.take ?? 1]);

export function resolveFile(script: AudioScript, name: string): ResolvedFile {
  const spec = script.files[name];
  const model = spec.model ?? script.model ?? DEFAULT_MODEL;
  const language = spec.language ?? script.language;
  const clips = spec.lines.map((l, i) => {
    const voice = script.voices[l.who] ?? l.who;
    if (!/^[A-Z][a-z]{2,15}$/.test(voice)) throw new Error(`${name}: no voice for "${l.who}"`);
    const [, tag, text] = /^(?:\[([^\]]+)\]\s*)?([\s\S]*)$/.exec((l.say ?? l.text).trim())!;
    const style = [LANGUAGE_STYLE[language ?? ''], l.style ?? tag].filter(Boolean).join('; ') || undefined;
    const cut = CUTS[clipHash(model, { voice, text, style, take: spec.take })];
    return { voice, text, style, gapBefore: i === 0 ? 0 : (l.gap ?? spec.gap ?? DEFAULT_GAP), take: spec.take, cut };
  });
  const chars = clips.reduce((s, c) => s + c.text.length, 0);
  const pad = script.pad ?? DEFAULT_PAD;
  const ready = READY[name];
  const readyBefore = Boolean(ready) && !spec.take && ready.lines === sha(spec.lines);
  const key =
    readyBefore
      ? ready.key
      : `tts/${name.replace(/\.mp3$/, '')}-${sha({ model, clips, pad, take: spec.take })}.mp3`;
  return { name, lessonId: script.lesson_id, model, language, clips, chars, key, readyBefore, pad };
}

export function findFile(name: string): ResolvedFile | null {
  for (const s of loadScripts()) {
    if (s.files?.[name]) return resolveFile(s, name);
  }
  return null;
}
