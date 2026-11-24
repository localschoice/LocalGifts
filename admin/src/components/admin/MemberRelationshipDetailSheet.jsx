"use client";

import { useState } from "react";
import { X, ChevronDown, Pencil, AlertCircle } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useMemberRelationship, useCorrectRank } from "@/hooks/useMemberRelationships";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { formatDate } from "@/utils";

// Module D — Member x Location Rank + Engagement engine. Admin-only (see
// API_DOCS.md §37) — this sheet is the only place these values are ever
// rendered anywhere in the app; never surface rank/engagement on any
// customer- or vendor-facing screen.
const RANK_ORDER = ["new", "visited", "returned", "regular", "top_local"];
const RANK_LABEL = {
  new: "New",
  visited: "Visited",
  returned: "Returned",
  regular: "Regular",
  top_local: "Top Local",
};
const RANK_STYLE = {
  new: "bg-muted text-muted-fg border-border",
  visited: "bg-blue-50 text-blue-600 border-blue-200",
  returned: "bg-purple-50 text-purple-600 border-purple-200",
  regular: "bg-gold/10 text-gold border-gold/20",
  top_local: "bg-success/10 text-success border-success/20",
};

const ENGAGEMENT_LABEL = { low: "Low", mid: "Mid", high: "High" };
const ENGAGEMENT_STYLE = {
  low: "bg-muted text-muted-fg border-border",
  mid: "bg-gold/10 text-gold border-gold/20",
  high: "bg-success/10 text-success border-success/20",
};

const SOURCE_LABEL = { order: "Order", check_in: "Check-in", redemption: "Redemption" };

function StatusBadge({ value, labelMap, styleMap }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${styleMap[value] ?? "bg-muted text-muted-fg border-border"}`}>
      {labelMap[value] ?? value}
    </span>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <span className="text-xs text-muted-fg">{label}</span>
      <span className="flex items-center text-xs text-right font-medium text-charcoal break-all">
        {value ?? "—"}
      </span>
    </div>
  );
}

function SectionTitle({ children }) {
  return <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">{children}</p>;
}

function Collapsible({ title, count, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-lg border border-border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left"
      >
        <span className="text-xs font-medium uppercase tracking-wider text-muted-fg">
          {title}{count != null ? ` (${count})` : ""}
        </span>
        <ChevronDown size={14} className={`text-muted-fg transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="space-y-2 border-t border-border p-3">{children}</div>}
    </div>
  );
}

/** Manual Rank correction — either direction, reason required. See API_DOCS.md
 * §37 PATCH /api/admin/member-relationships/:id/rank. */
function CorrectRankDialog({ open, onOpenChange, relationshipId, currentRank }) {
  const [rank, setRank] = useState(currentRank ?? "new");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const correctRank = useCorrectRank();

  const handleOpenChange = (next) => {
    if (next) {
      setRank(currentRank ?? "new");
      setReason("");
      setError("");
    }
    onOpenChange(next);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!reason.trim()) { setError("A reason is required for a manual correction."); return; }
    try {
      await correctRank.mutateAsync({ id: relationshipId, rank, reason: reason.trim() });
      onOpenChange(false);
    } catch (err) {
      // 400 missing/invalid rank or reason, 404 not found, 409 already this rank —
      // the API's message is already admin-readable (API_DOCS.md §37 error cases).
      setError(err.data?.message ?? err.message ?? "Failed to update rank.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Correct Rank</DialogTitle>
          <DialogDescription>
            Overrides the automatically computed Rank. Every correction is logged with your
            account and this reason.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-fg">New rank</label>
            <Select value={rank} onValueChange={setRank}>
              <SelectTrigger className="w-full cursor-pointer">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RANK_ORDER.map((r) => (
                  <SelectItem key={r} value={r}>{RANK_LABEL[r]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-fg">Reason (required)</label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. VIP override per partner request"
              rows={3}
              className="w-full rounded-2xl border border-transparent bg-input/50 px-3 py-2 text-sm outline-none transition-[color,box-shadow,background-color] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
            />
          </div>

          {error && (
            <p className="flex items-start gap-1.5 text-xs text-destructive">
              <AlertCircle size={13} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="cursor-pointer">
              Cancel
            </Button>
            <Button type="submit" disabled={correctRank.isPending} className="cursor-pointer">
              {correctRank.isPending ? "Saving…" : "Save correction"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function MemberRelationshipDetailSheet({ relationshipId, open, onOpenChange }) {
  const { data: rel, isLoading } = useMemberRelationship(relationshipId);
  const isDesktop = useMediaQuery("(min-width: 640px)");
  const [correctOpen, setCorrectOpen] = useState(false);

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side={isDesktop ? "right" : "bottom"}
          className={isDesktop
            ? "w-full sm:max-w-md flex flex-col overflow-hidden px-0 pt-0"
            : "flex flex-col overflow-hidden px-0 pt-0 max-h-[85dvh] rounded-t-xl"}
          showCloseButton={false}
        >
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-popover px-6 py-4">
            <SheetTitle>Member × Location detail</SheetTitle>
            <button
              onClick={() => onOpenChange(false)}
              className="rounded-md p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 pb-8">
            {isLoading ? (
              <div className="mt-6 space-y-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="flex justify-between py-2.5 border-b border-border">
                    <div className="h-3 w-20 animate-pulse rounded bg-surface-muted" />
                    <div className="h-3 w-28 animate-pulse rounded bg-surface-muted" />
                  </div>
                ))}
              </div>
            ) : rel ? (
              <div className="mt-4 space-y-6">
                <div>
                  <SectionTitle>Member</SectionTitle>
                  <Row label="Name" value={rel.member?.name} />
                  <Row label="Email" value={rel.member?.email} />
                  <Row label="Location" value={rel.location?.name} />
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <SectionTitle>Status</SectionTitle>
                    <button
                      type="button"
                      onClick={() => setCorrectOpen(true)}
                      className="flex cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      <Pencil size={12} /> Correct rank
                    </button>
                  </div>
                  <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border">
                    <span className="text-xs text-muted-fg">Rank</span>
                    <StatusBadge value={rel.rank} labelMap={RANK_LABEL} styleMap={RANK_STYLE} />
                  </div>
                  <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border">
                    <span className="text-xs text-muted-fg">Engagement</span>
                    <StatusBadge value={rel.engagement} labelMap={ENGAGEMENT_LABEL} styleMap={ENGAGEMENT_STYLE} />
                  </div>
                  <Row label="Rank updated" value={formatDate(rel.rank_updated_at)} />
                  <Row label="Engagement updated" value={formatDate(rel.engagement_updated_at)} />
                </div>

                <div>
                  <SectionTitle>Activity</SectionTitle>
                  <Row label="First valid activity" value={rel.first_valid_activity_at ? formatDate(rel.first_valid_activity_at) : "—"} />
                  <Row label="Last valid activity" value={rel.last_valid_activity_at ? formatDate(rel.last_valid_activity_at) : "—"} />
                  <Row label="Total valid activity" value={rel.valid_activity_count ?? 0} />
                </div>

                {rel.activity_events?.length > 0 && (
                  <Collapsible title="Activity history" count={rel.activity_events.length}>
                    {rel.activity_events.map((ev) => (
                      <div key={ev.id} className="rounded-lg border border-border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-charcoal">
                            {SOURCE_LABEL[ev.source] ?? ev.source}
                          </span>
                          <span className="text-xs text-muted-fg">{formatDate(ev.occurred_at)}</span>
                        </div>
                      </div>
                    ))}
                  </Collapsible>
                )}

                {rel.rank_history?.length > 0 && (
                  <Collapsible title="Rank history" count={rel.rank_history.length} defaultOpen>
                    {rel.rank_history.map((h) => (
                      <div key={h.id} className="rounded-lg border border-border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-charcoal">
                            {RANK_LABEL[h.previous_rank] ?? h.previous_rank} → {RANK_LABEL[h.new_rank] ?? h.new_rank}
                          </span>
                          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${h.changed_by === "admin" ? "bg-gold/10 text-gold border-gold/20" : "bg-muted text-muted-fg border-border"}`}>
                            {h.changed_by === "admin" ? "Manual" : "Automatic"}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-xs text-muted-fg">
                          <span>{formatDate(h.created_at)}</span>
                          {h.admin_email && <span>{h.admin_email}</span>}
                        </div>
                        {h.reason && <p className="mt-1.5 text-xs text-muted-fg">{h.reason}</p>}
                      </div>
                    ))}
                  </Collapsible>
                )}
              </div>
            ) : (
              <p className="mt-6 text-sm text-muted-fg">Relationship not found.</p>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <CorrectRankDialog
        open={correctOpen}
        onOpenChange={setCorrectOpen}
        relationshipId={relationshipId}
        currentRank={rel?.rank}
      />
    </>
  );
}
