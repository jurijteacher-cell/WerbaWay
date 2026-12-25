/** Скільки пікселів екрана зайнято закріпленими панелями: шапка вгорі, «Назад / Далі» і вкладки внизу. */
export function pinnedInsets(): { top: number; bottom: number } {
  const head = document.querySelector<HTMLElement>('.ww-topbar');
  const top = head && getComputedStyle(head).position === 'sticky' ? head.offsetHeight : 0;
  const turn = document.querySelector<HTMLElement>('.lp-turn');
  const bottom = turn ? Math.max(0, window.innerHeight - turn.getBoundingClientRect().top) : 0;
  return { top, bottom };
}
