/** Рівні — окремо від реєстру граматики, щоб не тягнути весь реєстр у браузер. */
export const LEVELS = ['A0', 'A1', 'A2', 'B1', 'B2'] as const;
export type Level = (typeof LEVELS)[number];

export function levelRank(level: string | null): number {
  const i = (LEVELS as readonly string[]).indexOf(level ?? '');
  return i === -1 ? LEVELS.length : i;
}
