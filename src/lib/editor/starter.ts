import { blockMd } from './model';

/** Кістяк нової лекції: цілі й перші розділи, як у решти уроків. Порожнє можна видалити. */
export function starterBody(): string {
  const goal = blockMd({ id: '', t: 'callout', tone: 'green', icon: '🎯', md: '<b>Po tej lekcji potrafisz:</b>\n\n- …' });
  const h = (icon: string, num: string, title: string) => blockMd({ id: '', t: 'section', icon, num, title });
  return [goal, h('📖', '1', 'Czytanie'), h('📚', '2', 'Słownictwo'), h('🧩', '3', 'Gramatyka'), h('🏠', '4', 'Praca domowa')].join('\n\n') + '\n';
}
