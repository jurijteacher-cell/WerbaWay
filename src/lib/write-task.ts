/**
 * Спільне для сервера й клієнта: чи просить текст учня щось написати — тоді під ним поле відповіді
 * з AI-перевіркою (Юра, 09–10.12.2026: «усі письмові завдання, на всіх рівнях — через GPT API»).
 * Польська («Napisz / Odpisz / Opisz / Wypisz / Zapisz / Ułóż / Przetłumacz…», «Odpowiedz pisemnie»,
 * «Odpowiedz na piśmie / na pytania», ліміт «80–100 słów»), англійська для курсів англомовних учнів («Write…»)
 * і кирилиця для перекладених інструкцій («Напиши / Запиши / Випиши…»).
 * Межі слова — через \p{L}: \b у JS не бачить ł, ż, кирилицю.
 */
export const WRITE_RE = new RegExp(
  [
    '(?<!\\p{L})(?:napisz|odpisz|dopisz|opisz|zapisz|wypisz|przepisz|ułóż|przetłumacz)(?:cie|my)?(?!\\p{L})',
    '(?<!\\p{L})odpowiedz(?:cie)?\\s+(?:krótko\\s+|pisemnie\\s+)?(?:pisemnie|na\\s+piśmie|na\\s+pytani|w\\s+zeszycie)',
    '(?<!\\p{L})uzupełnij\\s+w\\s+zeszycie',
    '(?<!\\p{L})oblicz\\s+i\\s+odpowiedz(?!\\p{L})',
    '\\d{2,3}\\s*[–—-]\\s*\\d{2,3}\\s*(?:słów|wyrazów|слів|слов)',
    '(?<!\\p{L})(?:напиш|запиш|випиш|выпиш|опиш)(?:и|іть|ите)(?!\\p{L})(?!\\s+(?:на\\s+)?(?:телефон|диктофон|аудіо|аудио|голос))',
  ].join('|'),
  'iu'
);

/** англ. «Write…» для курсів англомовних учнів — лише наказ із великої літери, не «I write…» і не «Write it in the chat» (розминка) */
const WRITE_EN_RE = /(?<!\p{L})Write(?:\s+(?:down|out))?(?!\p{L})(?![^.!?]*\bin\s+the\s+chat)/u;

/** текст HTML без тегів — для перевірки й для промпту AI-перевірки */
export function plainText(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/** письмове завдання: у тексті є інструкція «напиши…» (і в підсумку «☐ Napisz…» теж — Юра: «усі») */
export function isWriteTask(text: string): boolean {
  return WRITE_RE.test(text) || WRITE_EN_RE.test(text);
}

/**
 * Текст над вікном вправи. Там бувають і тексти для читання (лист «Napisz, czy będziesz…»), і усні
 * завдання («Opisz… powiedz»), і інструкції самої вправи («Ułóż…»), тож поле ставимо лише під
 * розминкою-записом: абзац «Zanim przeczytasz: … zapisz jedno słowo. Wrócimy do niego na końcu lekcji».
 * Повертає текст цього завдання (для AI-перевірки) або null.
 */
export function leadWriteTask(html: string): string | null {
  for (const para of html.split(/<\/p>|<\/li>/i)) {
    const t = plainText(para);
    if (t && !/odwróć\s+kartę/i.test(t) && /zanim\s+przeczytasz|wrócimy\s+do|na\s+końcu\s+lekcji/i.test(t) && isWriteTask(t)) return t;
  }
  return null;
}
