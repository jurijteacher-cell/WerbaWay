/** Диктанти (розділ «Письмо», вікно /embed/<урок>/pisanie): дані й порівняння слів. Опис — docs/WRITING.md */

export type DictMode = 'slowo' | 'pulapki' | 'czesc' | 'zdanie' | 'pamiec' | 'dane' | 'historia' | 'bledy';

export type DictItem = {
  id: string;
  /** слова в [дужках] пише учень, решта надрукована; без дужок — пише все */
  text: string;
  /** запис {audio_base}/audio/{a}.mp3 */
  a?: string;
  /** що озвучити, якщо не text (числа, прізвище по літерах) */
  say?: string;
  /** підпис: «Numer telefonu» */
  label?: string;
  /** картинка до слова: {asset_base}/anim/{anim}.json (Noto) або «img:назва.svg» */
  anim?: string;
  /** pulapki: слово з пропуском «_» і варіанти */
  hole?: string;
  options?: string[];
  answer?: string;
};

export type DictBlock = {
  block_id: string;
  title: string;
  mode: DictMode;
  /** historia: заголовок тексту */
  story?: string;
  /** pamiec: скільки секунд видно речення */
  seconds?: number;
  items: DictItem[];
};

export type DictData = { lesson_id: string; title: string; asset_base?: string; audio_base?: string; blocks: DictBlock[] };

export type DictToken = { pre: string; core: string; post: string; gap: boolean };

export function dictTokens(text: string): DictToken[] {
  const all = !text.includes('[');
  return text.split(/\s+/).filter(Boolean).map((raw) => {
    const gap = all || raw.includes('[');
    const m = raw.replace(/[[\]]/g, '').match(/^([„"«(]*)(.*?)([.,!?;:…”"»)]*)$/)!;
    return { pre: m[1], core: m[2], post: m[3], gap: gap && /[\p{L}\d]/u.test(m[2]) };
  });
}

export const plainDict = (text: string) => text.replace(/[[\]]/g, '');

/** Великі літери й розділові знаки не рахуються, польські літери — так. 7.45 = 7:45 = 07:45, 6.50 = 6,50. */
export function normWord(s: string): string {
  const t = s
    .normalize('NFC')
    .toLowerCase()
    .replace(/^[„"«»(]+|[.,!?;:…”"»)]+$/g, '')
    .trim();
  return /^\d+([.,:]\d+)?$/.test(t) ? t.replace(/[,:]/, '.').replace(/^0(?=\d)/, '') : t;
}

export const sameDictWord = (a: string, b: string) => normWord(a) === normWord(b);

export const isWritingModule = (code?: string) => !!code?.startsWith('pl-pisanie');
