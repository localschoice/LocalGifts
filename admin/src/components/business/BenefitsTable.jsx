"use client";

import { Loader2, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MANAGEMENT_STATUS_LABELS } from "@/lib/validations/business-benefit";

const TYPE_LABELS = {
  "Direct Benefit": "Instant",
  "Loyalty Reward": "Loyalty",
  "Spend & Unlock": "Unlock",
};

const TYPE_BADGE_CLASS = {
  "Direct Benefit": "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  "Loyalty Reward": "border-purple-500/30 bg-purple-500/10 text-purple-600 dark:text-purple-400",
  "Spend & Unlock": "border-gold/40 bg-gold/10 text-gold",
};

const STATUS_BADGE_CLASS = {
  draft: "border-border bg-surface-muted text-muted-fg",
  planned: "border-gold/40 bg-gold/10 text-gold",
  active: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  paused: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  ended: "border-border bg-surface-muted text-muted-fg",
  archived: "border-border bg-surface-muted text-muted-fg",
};

const FUNDING_LABELS = {
  location_funded: "Location-funded",
  lc_funded: "LC-funded",
};

// draft → planned → active ⇄ paused → ended → archived, with ended/archived
// both reactivatable straight back to active — mirrors
// business.deals.service.js's ALLOWED_TRANSITIONS on the backend.
const NEXT_ACTIONS = {
  draft: [{ status: "planned", label: "Publish" }],
  planned: [{ status: "active", label: "Activate" }],
  active: [{ status: "paused", label: "Pause" }, { status: "ended", label: "End" }],
  paused: [{ status: "active", label: "Resume" }, { status: "ended", label: "End" }],
  ended: [{ status: "active", label: "Reactivate" }, { status: "archived", label: "Archive" }],
  archived: [{ status: "active", label: "Reactivate" }],
};

function channelsLabel(deal) {
  const on = [];
  if (deal.dine_in_available) on.push("Physical");
  if (deal.pickup_available) on.push("Pickup");
  if (deal.delivery_available) on.push("Delivery");
  if (on.length === 3) return "All channels";
  if (on.length === 0) return "—";
  return on.join(" + ");
}

function usesLabel(deal) {
  const count = deal.uses_count ?? 0;
  return deal.usage_limit_count ? `${count} / ${deal.usage_limit_count}` : String(count);
}

export default function BenefitsTable({ benefits, isLoading, onEdit, onStatusChange, isChangingStatus, atActiveCap }) {
  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-16">
        <Loader2 className="animate-spin text-muted-fg" size={24} />
      </div>
    );
  }

  if (!benefits.length) {
    return (
      <div className="rounded-lg border border-dashed border-border p-10 text-center">
        <p className="text-sm text-muted-fg">No benefits in this tab yet.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-surface-muted text-xs font-medium uppercase tracking-wide text-muted-fg">
            <th className="px-4 py-3">Benefit</th>
            <th className="px-4 py-3">Type</th>
            <th className="px-4 py-3">Funding</th>
            <th className="px-4 py-3">Channels</th>
            <th className="px-4 py-3">Management status</th>
            <th className="px-4 py-3">Uses</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody>
          {benefits.map((deal) => {
            const status = deal.management_status ?? "draft";
            const actions = NEXT_ACTIONS[status] ?? [];
            return (
              <tr key={deal.id} className="border-b border-border last:border-0 hover:bg-surface-muted/60">
                <td className="px-4 py-3 font-medium text-charcoal">{deal.title_en || deal.title_nl || deal.title}</td>
                <td className="px-4 py-3">
                  <Badge variant="outline" className={TYPE_BADGE_CLASS[deal.deal_type] ?? ""}>
                    {(TYPE_LABELS[deal.deal_type] ?? deal.deal_type ?? "—").toUpperCase()}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-muted-fg">{FUNDING_LABELS[deal.funding_source] ?? "Location-funded"}</td>
                <td className="px-4 py-3 text-muted-fg">{channelsLabel(deal)}</td>
                <td className="px-4 py-3">
                  <Badge variant="outline" className={STATUS_BADGE_CLASS[status] ?? ""}>
                    {(MANAGEMENT_STATUS_LABELS[status] ?? status).toUpperCase()}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-muted-fg">{usesLabel(deal)}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1.5">
                    <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => onEdit(deal)}>
                      <Pencil size={13} /> Edit
                    </Button>
                    {actions.map((a) => {
                      // Only actions that move a benefit *into* "active" are
                      // gated by the active-benefit cap — Pause/End/Archive
                      // always stay available (that's how a partner frees a
                      // slot in the first place).
                      const blockedByCap = a.status === "active" && atActiveCap;
                      return (
                        <Button
                          key={a.status}
                          size="sm"
                          variant="outline"
                          disabled={isChangingStatus || blockedByCap}
                          title={blockedByCap ? "3 benefits are already active — pause or end one first." : undefined}
                          className="cursor-pointer"
                          onClick={() => onStatusChange(deal, a.status)}
                        >
                          {a.label}
                        </Button>
                      );
                    })}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
