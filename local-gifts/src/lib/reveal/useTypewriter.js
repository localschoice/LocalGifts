'use client';

import { useCallback, useEffect, useState } from 'react';
import { msPerChar } from './cardMotion';

function prefersReducedMotion() {
  try { return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

/**
 * Types `text` out character by character once `active` turns true. Reduced motion (or `instant`) shows the whole text at once.
 * Remount (key) to type a different text. `complete()` finishes immediately (a tap on the card).
 * @returns {{ count: number, done: boolean, complete: () => void }}
 */
export function useTypewriter(text, active, { instant = false } = {}) {
  const length = text?.length ?? 0;
  const [count, setCount] = useState(() => (instant || prefersReducedMotion() ? length : 0));

  useEffect(() => {
    if (!active || count >= length) return undefined;
    const step = msPerChar(length);
    const id = setInterval(() => {
      setCount((c) => {
        if (c >= length) { clearInterval(id); return c; }
        return c + 1;
      });
    }, step);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart only when typing is (re)activated, not on every tick
  }, [active, length]);

  const complete = useCallback(() => setCount(length), [length]);
  return { count: Math.min(count, length), done: count >= length, complete };
}
