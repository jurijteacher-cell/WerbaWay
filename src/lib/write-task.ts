/** Спільне для сервера й клієнта: чи просить текст щось написати («Napisz…», «Opisz…»). */
export const WRITE_RE = /\b(napisz|opisz|zapisz|wypisz|ułóż|przepisz|odpowiedz\s+na\s+pytani\w*|uzupełnij\s+w\s+zeszycie)/i;

/** текст HTML без тегів — для перевірки й для промпту AI-перевірки */
export function plainText(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
