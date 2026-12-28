import { leadWriteTask, plainText } from '@/lib/write-task';

/** Скільки тексту перед вправою робить його окремою сторінкою (менше — це підпис до вправи) */
export const LEAD_MIN_CHARS = 200;
const RICH_RE = /<(img|table|ul|ol|a|details)\b/i;
/** правило, пастка, цікавинка, приклад із перекладом — це зміст уроку, його не прибираємо */
export const CONTENT_RE = /[💡📌⚠✓✗→]|Ciekawostka|Пастка|Na koniec:|\.\)/u;
/** пояснення «як робити» перед тренажером, картками чи розмовою бувають довшими, але це той самий підпис */
const CAPTION_KINDS: string[] = ['vocab', 'comm-tasks', 'pictures', 'dialogi', 'czytaj-glosno', 'sluchaj-wybierz', 'liczby', 'czytanie', 'karty', 'alfabet', 'pisanie'];
const CAPTION_MAX = 420;
/** корисні фрази до розмови («Przydatne zwroty», «Warto użyć») — це матеріал, а не пояснення, як робити вправу */
const PHRASES_RE = /zwroty|warto użyć|phrases|używaj|🧰|💬/iu;

/** Текст перед вправою — лише підпис «як робити»: учень його не бачить (Юра, 26.12.2026) */
export function isCaption(html: string, kind: string): boolean {
  const max = CAPTION_KINDS.includes(kind) ? CAPTION_MAX : LEAD_MIN_CHARS;
  return plainText(html).length < max && !RICH_RE.test(html) && !PHRASES_RE.test(html) && !CONTENT_RE.test(html) && !leadWriteTask(html);
}
