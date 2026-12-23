'use client';

/**
 * LocalGifts for Kids: the Kids world has its own react-query cache. Query keys do not carry the world, so a shared cache would
 * show regular results ('/discover') for a moment on the Kids page ('/kids/discover') before the world=kids request returns.
 * One client per browser session (shared by the Kids shell and the standalone Kids pages); a fresh one per server render.
 */
import { QueryClient } from '@tanstack/react-query';

const makeClient = () =>
  new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

let browserClient = null;
let leftKids = false;

export function getKidsQueryClient() {
  if (typeof window === 'undefined') return makeClient();
  if (!browserClient) browserClient = makeClient();
  return browserClient;
}

/** Called when the visitor leaves the Kids world: the regular cache may be stale for account data changed in Kids (favorites, wishes). */
export function markLeftKids() {
  leftKids = true;
}

export function consumeLeftKids() {
  const was = leftKids;
  leftKids = false;
  return was;
}
