/**
 * discover.places (spec §3, screen 001B) — real content, TASK 23 Part C.
 */
import { DiscoverShell } from '@/components/discover/DiscoverShell';

export default function DiscoverPlacesPage() {
  return <DiscoverShell initialTab="places" />;
}
