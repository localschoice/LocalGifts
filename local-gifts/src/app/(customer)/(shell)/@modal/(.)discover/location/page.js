/**
 * Intercepted /discover/location — renders LocationSheet.jsx ON TOP of
 * whatever page is already mounted, same pattern as
 * @modal/(.)discover/filters/page.js (see that file's own header comment).
 * The non-intercepted fallback (hard load) lives at
 * ../../discover/location/page.js.
 */
import { LocationSheet } from '@/components/discover/LocationSheet';

export default function InterceptedLocationModal() {
  return <LocationSheet />;
}
