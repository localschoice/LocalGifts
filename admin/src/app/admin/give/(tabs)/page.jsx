"use client";

/**
 * Give Overview (spec §3; mock: LG_Give_Admin_FINAL.pdf page 2, left
 * panel) — Give Admin (track 02) TASK 4's real deliverable, replacing
 * TASK 1's placeholder at this same route.
 *
 * The one hard rule (spec's own words, restated here since it's the whole
 * technical point of this screen): "Counts use one server snapshot/time
 * basis so cards and rows cannot visibly disagree." Every number on this
 * page — the summary cards AND the issue-row counts — comes from the
 * SAME single `GET /api/admin/give/overview` response
 * (`services/adminGive.overview.service.js`'s own header explains how
 * that's enforced server-side, not just by convention here).
 */
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Loader2, AlertTriangle, Clock } from "lucide-react";
import { useGiveOverview } from "@/hooks/useGiveOverview";
import { getAdminBasePath } from "@/lib/adminPortal";
import GiveAuditDetailSheet from "@/components/admin/GiveAuditDetailSheet";
import { formatDate } from "@/utils";

const TOP_ISSUES_COMPACT_COUNT = 5; // mock's own "~3-5 rows" — the API returns every real issue bucket (never many, see the service's own comment), this is a display-only cap

function deepLinkHref(base, { target, id }) {
  return target === "business" ? `${base}/business/${id}` : `${base}/gifts/${id}`;
}

const ACTIVITY_ACTION_LABEL = {
  location_coordinates_corrected: "location corrected",
  gift_base_fields_updated: "gift data updated",
  give_category_assigned: "category assigned",
  give_preferences_updated: "preferences updated",
  give_occasions_updated: "occasions updated",
  taxonomy_item_created: "taxonomy item created",
  taxonomy_item_updated: "taxonomy item updated",
  taxonomy_item_activated: "taxonomy item activated",
  taxonomy_item_deactivated: "taxonomy item deactivated",
  taxonomy_item_reordered: "taxonomy reordered",
  taxonomy_item_deleted: "taxonomy item deleted",
};

function SummaryCard({ label, value }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-4 py-3">
      <p className="text-2xl font-semibold text-charcoal">{value}</p>
      <p className="mt-0.5 text-xs text-muted-fg">{label}</p>
    </div>
  );
}

export default function GiveOverviewPage() {
  const giveBase = getAdminBasePath(usePathname()) + "/give";
  const { data: overview, isLoading, isError } = useGiveOverview();
  const [showAllIssues, setShowAllIssues] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState(null);

  if (isLoading) {
    return <div className="flex justify-center py-16"><Loader2 size={20} className="animate-spin text-muted-fg" /></div>;
  }
  if (isError || !overview) {
    return <p className="text-sm text-destructive">Failed to load overview.</p>;
  }

  const { counts, top_issues: topIssues, recent_activity: recentActivity, snapshot_at: snapshotAt } = overview;

  return (
    <div className="space-y-6">
      <p className="text-[11px] text-muted-fg">
        One consistent snapshot as of {formatDate(snapshotAt)} — every number below is computed from the same read.
      </p>

      {/* ── Summary cards ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryCard label="LIVE businesses" value={counts.live_businesses} />
        <SummaryCard label="LIVE Gifts" value={counts.live_gifts} />
        <SummaryCard label="Complete matching data" value={counts.complete_matching} />
        <SummaryCard label="Gifts unavailable now" value={counts.unavailable_now} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryCard label="Location issues" value={counts.location_issues} />
        <SummaryCard label="Data issues" value={counts.data_issues} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* ── Top actionable issues — API returns every real bucket
            (never many, at most ~9 possible reason codes), this view just
            displays the mock's own compact "~3-5 rows" by default ────── */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Top issues</h2>
            {topIssues.length > TOP_ISSUES_COMPACT_COUNT && (
              <button type="button" onClick={() => setShowAllIssues((v) => !v)} className="cursor-pointer text-xs font-medium text-gold hover:underline">
                {showAllIssues ? "Show less" : `View all (${topIssues.length})`}
              </button>
            )}
          </div>
          <div className="rounded-lg border border-border bg-surface overflow-hidden">
            {topIssues.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-muted-fg">No issues right now.</p>
            ) : (
              <ul className="divide-y divide-border">
                {(showAllIssues ? topIssues : topIssues.slice(0, TOP_ISSUES_COMPACT_COUNT)).map((issue) => (
                  <li key={issue.reason}>
                    <Link href={deepLinkHref(giveBase, issue.deep_link)} className="flex items-center gap-2.5 px-4 py-2.5 hover:bg-surface-muted transition-colors">
                      <AlertTriangle size={14} className="shrink-0 text-gold" />
                      <span className="min-w-0 flex-1 truncate text-sm text-charcoal">
                        <strong>{issue.count}</strong> {issue.label}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* ── Recent activity — click a row for the full audit record
            (spec §9: actor/action/target/before/after/timestamp/reason —
            this summary line alone doesn't carry all of that, the detail
            sheet does) ────────────────────────────────────────────────── */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Recent activity</h2>
          <div className="rounded-lg border border-border bg-surface overflow-hidden">
            {recentActivity.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-muted-fg">No recent Give-related activity.</p>
            ) : (
              <ul className="divide-y divide-border">
                {recentActivity.map((event, i) => (
                  <li key={`${event.entity_id}-${event.created_at}-${i}`}>
                    <button type="button" onClick={() => setSelectedEvent(event)} className="flex w-full items-start gap-2.5 px-4 py-2.5 text-left hover:bg-surface-muted transition-colors cursor-pointer">
                      <Clock size={13} className="mt-0.5 shrink-0 text-muted-fg" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-charcoal">
                          {event.entity_label ?? event.entity_type} — {ACTIVITY_ACTION_LABEL[event.action] ?? event.action}
                        </span>
                        <span className="block text-[11px] text-muted-fg">{formatDate(event.created_at)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <GiveAuditDetailSheet event={selectedEvent} onOpenChange={(open) => { if (!open) setSelectedEvent(null); }} />
    </div>
  );
}
