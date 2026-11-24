"use client";

import { useEffect, useState } from "react";
import { ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";

const STATUS_STYLE = {
  pending:  "bg-gold/10 text-gold border-gold/30",
  accepted: "bg-success/10 text-success border-success/30",
  rejected: "bg-destructive/10 text-destructive border-destructive/30",
  expired:  "bg-surface-muted text-muted-fg border-border",
};

const STATUS_LABEL = {
  pending:  "Pending",
  accepted: "Accepted",
  rejected: "Declined",
  expired:  "Expired",
};

function minutesAgo(iso) {
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
}

function formatClaimedAt(iso) {
  const date = new Date(iso);
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const isToday = date.toDateString() === new Date().toDateString();
  if (isToday) return `Today ${time}`;
  return `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${time}`;
}

// Ticks every 30s so a pending row's "· N min" keeps counting up live
// instead of freezing between data refreshes.
function PendingElapsed({ createdAt }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(id);
  }, []);
  return <span> · {minutesAgo(createdAt)} min</span>;
}

function StatusBadge({ claim }) {
  const style = STATUS_STYLE[claim.status] ?? "bg-surface-muted text-muted-fg border-border";
  return (
    <span className={`inline-flex w-fit items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${style}`}>
      {STATUS_LABEL[claim.status] ?? claim.status}
      {claim.status === "pending" && <PendingElapsed createdAt={claim.created_at} />}
    </span>
  );
}

const GRID_COLS = "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_140px_170px_90px]";

export default function ClaimsTable({ claims, isLoading, onOpen }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <div className={`grid ${GRID_COLS} min-w-190 items-center gap-3 border-b border-border px-5 py-3 text-xs font-medium tracking-wider text-muted-fg uppercase`}>
        <span>Member</span>
        <span>Benefit</span>
        <span>Claimed</span>
        <span>Status</span>
        <span className="text-right">Action</span>
      </div>

      <div className="min-w-190 divide-y divide-border">
        {isLoading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className={`grid ${GRID_COLS} items-center gap-3 px-5 py-3.5`}>
              {Array.from({ length: 5 }).map((__, j) => (
                <div key={j} className="h-3.5 w-full animate-pulse rounded bg-surface-muted" />
              ))}
            </div>
          ))
        ) : claims.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center text-sm text-muted-fg">
            <ClipboardList size={32} className="opacity-30" />
            <p>No claims here.</p>
          </div>
        ) : (
          claims.map((claim) => (
            <div key={claim.id} className={`grid ${GRID_COLS} items-center gap-3 px-5 py-3.5`}>
              <span className="truncate text-sm font-medium text-charcoal">{claim.customer_name ?? "—"}</span>
              <span className="truncate text-sm text-charcoal">{claim.deal_title}</span>
              <span className="text-xs whitespace-nowrap text-muted-fg">{formatClaimedAt(claim.created_at)}</span>
              <StatusBadge claim={claim} />
              <div className="text-right">
                <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => onOpen(claim.id)}>
                  Open
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
