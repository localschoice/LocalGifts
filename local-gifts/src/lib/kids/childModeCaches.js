'use client';

/**
 * Kids phase 2: entering or leaving child mode changes the actor on this device (adult <-> child), so every cached personal response is
 * dropped from both react-query caches (the regular one and the Kids world's own, lib/kids/queryClient.js). Catalogue data is cheap to
 * refetch; a stale adult list in child mode (or child data after the gate) is not acceptable.
 */
import { getKidsQueryClient } from '@/lib/kids/queryClient';

// resetQueries, not clear(): clear() strands screens that are still mounted (their observers keep a removed query that never refetches,
// e.g. a guard waiting for its first answer forever). Reset drops every cached result and refetches only what is on screen.
function reset(qc) {
  if (!qc) return;
  qc.cancelQueries().catch(() => {});
  qc.resetQueries().catch(() => {});
}

export function clearPersonalCaches(queryClient) {
  try { reset(queryClient); } catch { /* nothing cached */ }
  try { reset(getKidsQueryClient()); } catch { /* nothing cached */ }
}
