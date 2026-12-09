/** Спільне для сервера й клієнта: який це тип письмового завдання (Юра, 09.12.2026). */

/** «80–100 słów», «ok. 120 słów», «do 50 słów», «min. 100 słów» → межі */
export function targetWords(
  prompt: string,
): { min?: number; max?: number } | null {
  const s = prompt.replace(/\s+/g, " ");
  let m =
    /(\d{2,3})\s*[–—-]\s*(\d{2,3})\s*(?:słów|słowa|wyrazów|слів|слова)/i.exec(
      s,
    );
  if (m) return { min: +m[1], max: +m[2] };
  m =
    /(?:do|maks\.?|maksymalnie|не більше)\s*(\d{2,3})\s*(?:słów|wyrazów|слів)/i.exec(
      s,
    );
  if (m) return { max: +m[1] };
  m =
    /(?:min\.?|minimum|co najmniej|щонайменше)\s*(\d{2,3})\s*(?:słów|wyrazów|слів)/i.exec(
      s,
    );
  if (m) return { min: +m[1] };
  m = /(?:ok\.?|około|приблизно)?\s*(\d{2,3})\s*(?:słów|wyrazów|слів)/i.exec(s);
  if (m) return { min: Math.round(+m[1] * 0.9), max: Math.round(+m[1] * 1.1) };
  return null;
}

/** «Napisz 3 zdania», «kilka zdań», «odpowiedz na pytania», «ułóż zdania» — не текст на іспит, а кілька речень */
const SENTENCES_RE =
  /\b(\d+|jedno|dwa|dwie|trzy|cztery|pięć|sześć|kilka|parę|krótkie|proste)\s+(zdań|zdania|zdanie|pytań|pytania)|\bodpowiedz\w*\s+(krótko\s+)?na\s+pytani|\bułóż\w*\s+(\w+\s+)?zdani|\bzapisz\w*\s+(\w+\s+)?zdani|\bdokończ\w*\s+zdani|\bjednym\s+zdaniem|речен/i;
const GENRE_RE =
  /\b(e-?mail|list|ogłoszeni|zaproszeni|wiadomoś|opowiadani|recenzj|rozprawk|opis\b|artykuł|notatk)/i;

export function isSentencesTask(
  prompt: string,
  words: number,
  hasTarget: boolean,
): boolean {
  if (SENTENCES_RE.test(prompt) && !(hasTarget && GENRE_RE.test(prompt)))
    return true;
  // немає ні ліміту слів, ні жанру, а написано мало — це кілька речень
  return !hasTarget && !GENRE_RE.test(prompt) && words < 45;
}
