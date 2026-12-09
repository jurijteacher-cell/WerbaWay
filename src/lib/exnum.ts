/** «3. Powinienem czy powinnam?» → «Powinienem czy powinnam?»: авторський номер блоку з JSON учневі не показуємо — сторінки нумеруються за розділом (3.1, 3.2…). */
export function stripExNum(s: string): string {
  return s.replace(/^\s*\d+[.)]\s+(?=\S)/, '');
}
