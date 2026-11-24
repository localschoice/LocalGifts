/**
 * give (UXUI pack §3, mock screen "1 Give (start)") — the bottom nav's
 * real "Give" tab destination. See GiveEntryScreen.jsx for the actual
 * UI/logic (replaces the old 3-step flow's Step 1 "Basics", moved to
 * /give/budget).
 */
import { GiveEntryScreen } from '@/components/give/GiveEntryScreen';

export default function GivePage() {
  return <GiveEntryScreen />;
}
