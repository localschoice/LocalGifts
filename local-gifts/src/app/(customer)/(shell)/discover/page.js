/**
 * discover.gifts (spec §3, screen 001) — real content, TASK 23 Part B.
 * See src/components/discover/DiscoverShell.jsx for the actual UI/logic.
 */
import { DiscoverShell } from '@/components/discover/DiscoverShell';

export default function DiscoverGiftsPage() {
  return <DiscoverShell initialTab="gifts" />;
}
