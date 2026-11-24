"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { getAdminBasePath } from "@/lib/adminPortal";
import { useTogetherReviewCount } from "@/hooks/useTogetherReview";

/**
 * Give Admin (track 02) — TASK 1's own shell. A small internal nav across
 * the three INDEX-level views only (Overview/Taxonomy/Match Preview) — the
 * task's own brief leaves the tabs-vs-left-rail choice open ("your call,
 * check which this codebase's other multi-view admin sections use").
 * Checked both real precedents named in the brief: `/admin/lg`'s `Tabs`
 * (radix, client-state — all its views live on ONE route, switching by
 * local state) and `/admin/locations/[id]` (a detail page with its own
 * back-arrow, no persistent tab bar at all). Neither is quite this shape:
 * Give Admin's three index views are REAL, separately-linkable routes
 * (`/admin/give`, `/admin/give/taxonomy`, `/admin/give/match-preview` — later
 * tasks' own "deep-link into the right context" requirement for Overview's
 * issue rows needs real URLs, not client tab state). Built as plain
 * `<Link>`s with `usePathname()`-driven active styling instead — visually
 * matching `TabsList`/`TabsTrigger`'s own pill look (`components/ui/tabs.jsx`)
 * for consistency, but real navigation, not `Tabs.Root`'s uncontrolled
 * client state which would lose deep-linkability.
 *
 * Deliberately NOT rendered by a shared `/admin/give/layout.jsx` wrapping
 * every route under this segment — that would also wrap the two DETAIL
 * routes (`business/[id]`, `gifts/[id]`, TASK 2/3's own placeholders here),
 * which the spec's own Architecture section (§1) treats as separate views
 * with their own back-navigation, not sub-tabs of the index. Scoped instead
 * to a `(tabs)` route group's own layout.jsx (no URL segment added) so only
 * the three real index routes get this nav.
 */
// Direct user request — "Businesses"/"Gifts" added as real, separately-
// linkable directory routes (same shape as the 3 original tabs, not client
// state) — a proper browse/search entry point into Business Detail/Gift
// Detail living in this section's own nav, replacing the "Give →" links
// that used to be bolted onto /admin/locations and /admin/lg (track 02
// TASK 6's own nav-gap fix — removed now that this exists).
// Portal-aware — direct user report: these used to always point at
// /admin/give/* regardless of being rendered under /lg-admin/give, which
// bounced an /lg-admin visitor out of the portal the moment they clicked
// a tab.
function buildTabs(base) {
  return [
    { key: "overview", label: "Overview", href: base },
    { key: "businesses", label: "Businesses", href: `${base}/businesses` },
    { key: "gifts", label: "Gifts", href: `${base}/gifts` },
    // Simplified gift mapping (27 Oct 2026): the old Wishes / Matching / Taxonomy / Match Preview tabs are retired from the menu -
    // Gifts are classified on the Gift itself and the options live under Gift options. (The routes still exist for history.)
    { key: "together-review", label: "Together review", href: `${base}/together-review` },
  ];
}

export default function GiveSubNav() {
  const pathname = usePathname();
  const giveBase = `${getAdminBasePath(pathname)}/give`;
  const tabs = buildTabs(giveBase);
  const togetherCount = useTogetherReviewCount();

  return (
    <nav className="inline-flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-full bg-muted p-1">
      {tabs.map((tab) => {
        const active = tab.href === giveBase ? pathname === tab.href : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.key}
            href={tab.href}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
              active ? "bg-background text-charcoal shadow-sm" : "text-muted-fg hover:text-charcoal"
            )}
          >
            {tab.label}
            {tab.legacy && (
              <span className="ml-1.5 rounded-full border border-border bg-background px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-muted-fg" title="Belongs to the previous Give. Use Wishes (R2) for the new Give." data-testid={`give-tab-legacy-${tab.key}`}>Legacy</span>
            )}
            {tab.key === "together-review" && togetherCount > 0 && (
              <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-gold/20 px-1.5 text-xs font-semibold text-charcoal" data-testid="together-review-count">{togetherCount}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
