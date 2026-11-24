/**
 * discover.filters — real UI in src/components/discover/FiltersSheet.jsx
 * (shared with the intercepted modal route,
 * @modal/(.)discover/filters/page.js). This is the non-intercepted
 * fallback: reached on a hard load (typed URL, refresh, shared link) with
 * no page already mounted underneath to overlay. See FiltersSheet.jsx's
 * own header comment for the full reasoning.
 */
import { FiltersSheet } from '@/components/discover/FiltersSheet';

export default function DiscoverFiltersPage() {
  return <FiltersSheet />;
}
