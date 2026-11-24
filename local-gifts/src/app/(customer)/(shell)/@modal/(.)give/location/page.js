/**
 * Intercepted /give/location — renders GiveLocationSheet.jsx ON TOP of
 * whatever Give screen is already mounted, same pattern
 * @modal/(.)discover/location/page.js already established (see that
 * file's own header comment). Non-intercepted fallback lives at
 * ../../../give/location/page.js.
 */
import { GiveLocationSheet } from '@/components/give/GiveLocationSheet';

export default function InterceptedGiveLocationModal() {
  return <GiveLocationSheet />;
}
