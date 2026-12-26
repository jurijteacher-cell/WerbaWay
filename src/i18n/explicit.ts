import { headers } from 'next/headers';
import { LOCALE_EXPLICIT_HEADER, LOCALE_SITE_HEADER, type Locale } from './config';

function header(name: string): string | null {
  try {
    return headers().get(name);
  } catch {
    return null; // поза запитом (скрипти, білд)
  }
}

/** Чи людина сама обрала мову (перемикач, кука, ?lang=), а не дістала типову українську. */
export function localeChosen(): boolean {
  return header(LOCALE_EXPLICIT_HEADER) === '1';
}

/** Російська копія лекції, поряд з якою є український оригінал: `…-ru`, `…-ru-vocab` тощо. */
const RU_COPY = /-ru(-(vocab|grammar|grammar-board|hw|comm-tasks|slides|pictures|exam|test|mock))?(\.json)?$/;

/**
 * Чи підставляти українську карту в лекцію, написану російською (`.uk.json`).
 *
 * На сайті — так: інтерфейс типово український, і лекція має бути тією самою мовою, навіть коли
 * учень перемикача не чіпав (Юра, 26.12.2026). Російською її читають, обравши RU.
 * Винятки, де без явного вибору лишається російська:
 *  · вікно вправи без ?lang= (iframe Notion) — мови учня там не видно;
 *  · копія `-ru` — її дають саме російськомовному, український оригінал стоїть поряд.
 */
export function applyUkMap(locale: Locale, name = ''): boolean {
  if (locale !== 'uk' || localeChosen()) return true;
  return header(LOCALE_SITE_HEADER) === '1' && !RU_COPY.test(name);
}
