/**
 * discover.search (spec §3, screen 001C) — real content, TASK 23 Part D.
 * Search is scoped to whichever tab is already active (§20.3) — no
 * `initialTab` override here (unlike /discover and /discover/places),
 * so the store's own current tab selection is preserved.
 */
import { DiscoverShell } from '@/components/discover/DiscoverShell';

export default function DiscoverSearchPage() {
  return <DiscoverShell autoFocusSearch />;
}
