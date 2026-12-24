'use client';

/**
 * LocalGifts for Kids phase 2: render `child` while this device is in child mode, else the regular (phase 1) `children`.
 * Nothing renders before hydration: the child-session token lives in localStorage, and mounting the regular screen for even one frame
 * would start its adult requests (/api/lg/me/*) that a child-mode device must never send.
 */
import { useSyncExternalStore } from 'react';
import { useChildMode } from '@/hooks/useChildMode';

const noop = () => () => {};
export function useHydrated() {
  return useSyncExternalStore(noop, () => true, () => false);
}

export function ChildModeSwap({ child, children, fallback = null }) {
  const hydrated = useHydrated();
  const { active } = useChildMode();
  if (!hydrated) return fallback;
  return active ? child : children;
}
