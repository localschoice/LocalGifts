/**
 * Intercepted /discover/filters — renders FiltersSheet.jsx ON TOP of
 * whatever page is already mounted (Discover Gifts/Places/Search) when
 * reached via a client-side navigation from within (shell), per Next's own
 * documented modal pattern:
 * https://nextjs.org/docs/app/building-your-application/routing/intercepting-routes#modals
 * The non-intercepted fallback (hard load) lives at
 * ../../discover/filters/page.js. See FiltersSheet.jsx's own header
 * comment for the full reasoning — this file is intentionally a thin
 * wrapper, not a second implementation.
 */
import { FiltersSheet } from '@/components/discover/FiltersSheet';

export default function InterceptedFiltersModal() {
  return <FiltersSheet />;
}
