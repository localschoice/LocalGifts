/**
 * discover.location — real UI in src/components/discover/LocationSheet.jsx
 * (shared with the intercepted modal route,
 * @modal/(.)discover/location/page.js). This is the non-intercepted
 * fallback: reached on a hard load (typed URL, refresh, shared link) with
 * no page already mounted underneath to overlay. See LocationSheet.jsx's
 * own header comment for the full reasoning.
 */
import { LocationSheet } from '@/components/discover/LocationSheet';

export default function DiscoverLocationPage() {
  return <LocationSheet standalone />;
}
