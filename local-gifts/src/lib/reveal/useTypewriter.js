'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { msPerChar } from './cardMotion';

const QUERY = '(prefers-reduced-motion: reduce)';
function subscribeReduced(onChange) {
  try {
    const mq = window.matchMedia?.(QUERY);
    mq?.addEventListener?.('change', onChange);
    return () => mq?.removeEventListener?.('change', onChange);
  } catch { return () => {}; }
}
function prefersReducedMotion() {
  try { return typeof window !== 'undefined' && !!window.matchMedia?.(QUERY).matches; } catch { return false; }
}

/**
 * Types `text` out character by character once `active` turns true. Reduced motion (or `instant`) shows the whole text at once.
 * Remount (key) to type a different text. `complete()` finishes immediately (a tap on the card).
 * Reduced motion is read through useSyncExternalStore: the server snapshot (false) is used while hydrating and the real setting right
 * after, so the server and the first browser render always agree (no hydration mismatch) and nothing is typed for those visitors.
 * @returns {{ count: number, done: boolean, complete: () => void }}
 */
export function useTypewriter(text, active, { instant = false } = {}) {
  const length = text?.length ?? 0;
  const reduced = useSyncExternalStore(subscribeReduced, prefersReducedMotion, () => false);
  const [count, setCount] = useState(() => (instant ? length : 0));
  const whole = instant || reduced;

  useEffect(() => {
    if (whole || !active || count >= length) return undefined;
    const step = msPerChar(length);
    const id = setInterval(() => {
      setCount((c) => {
        if (c >= length) { clearInterval(id); return c; }
        return c + 1;
      });
    }, step);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart only when typing is (re)activated, not on every tick
  }, [active, length, whole]);

  const complete = useCallback(() => setCount(length), [length]);
  const shown = whole ? length : Math.min(count, length);
  return { count: shown, done: shown >= length, complete };
}
