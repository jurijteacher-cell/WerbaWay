'use client';

import { useEffect, useState } from 'react';

/**
 * Зв'язок між дошкою учня (StudentBoard) і кнопкою «Дошка» в чаті (ClassDock):
 * дошка повідомляє свій стан, кнопка просить її відкрити. Обидва живуть у StudentDock.
 */
export type StudentBoardState = 'none' | 'invited' | 'accepted' | 'declined';

let state: StudentBoardState = 'none';
let opener: (() => void) | null = null;
const subs = new Set<(s: StudentBoardState) => void>();

export function setStudentBoardState(s: StudentBoardState) {
  if (s === state) return;
  state = s;
  subs.forEach((f) => f(s));
}

/** StudentBoard реєструє, що робити на «Дошка» в чаті; повертає відписку */
export function registerBoardOpener(fn: () => void) {
  opener = fn;
  return () => {
    if (opener === fn) opener = null;
  };
}

export function openStudentBoard() {
  opener?.();
}

export function useStudentBoardState(): StudentBoardState {
  const [s, setS] = useState(state);
  useEffect(() => {
    setS(state);
    subs.add(setS);
    return () => {
      subs.delete(setS);
    };
  }, []);
  return s;
}
