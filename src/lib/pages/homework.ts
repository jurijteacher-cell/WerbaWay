/** Домашка: текст розділу ріжеться на завдання — за підзаголовками «### » і лініями «---» */
export function splitHomeworkHtml(html: string): string[] {
  return html.split(/(?=<h3\b)|<hr\s*\/?>/i).filter((x) => x.trim());
}
