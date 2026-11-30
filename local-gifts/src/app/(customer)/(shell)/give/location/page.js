/**
 * give.location (spec §2, screens L1/L2) — TASK 7. Real UI in
 * src/components/give/GiveLocationSheet.jsx (shared with the intercepted
 * modal route, @modal/(.)give/location/page.js). Non-intercepted fallback:
 * reached on a hard load (typed URL, refresh, shared link) — same pattern
 * discover/location/page.js already established, reused here.
 */
import { GiveLocationSheet } from '@/components/give/GiveLocationSheet';

export default function GiveLocationPage() {
  return <GiveLocationSheet standalone />;
}
