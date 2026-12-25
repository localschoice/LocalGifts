/**
 * give (UXUI pack §3, mock screen "1 Give (start)") — the bottom nav's
 * real "Give" tab destination. See GiveEntryScreen.jsx for the actual
 * UI/logic (replaces the old 3-step flow's Step 1 "Basics", moved to
 * /give/budget). Geven V2 is shown only when NEXT_PUBLIC_GEVEN_V2=1 (lib/gevenV2.js); otherwise the previous page.
 */
import { GiveEntryScreen } from '@/components/give/GiveEntryScreen';
import { GiveEntryScreenV1 } from '@/components/give/GiveEntryScreenV1';
import { GEVEN_V2 } from '@/lib/gevenV2';

export default function GivePage() {
  return GEVEN_V2 ? <GiveEntryScreen /> : <GiveEntryScreenV1 />;
}
