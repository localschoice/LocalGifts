"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function minutesUntil(iso) {
  return Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60000));
}

function Row({ dotClassName, title, subtitle, badgeLabel, badgeClassName, href }) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 hover:bg-surface-muted/60 -mx-1 px-1 rounded-md"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <span className={`mt-1.5 size-1.5 shrink-0 rounded-full ${dotClassName}`} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-charcoal">{title}</p>
          <p className="truncate text-xs text-muted-fg">{subtitle}</p>
        </div>
      </div>
      <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${badgeClassName}`}>
        {badgeLabel}
      </span>
    </Link>
  );
}

// Only real signals — new orders awaiting a decision, and claims waiting on
// review. No fabricated content (e.g. inventory alerts — this app has no
// stock-tracking system at all).
export default function OverviewNeedsAttention({ ordersNeedingDecision, claimsNeedingReview, isLoading }) {
  const oldestOrder = ordersNeedingDecision?.[0];
  const oldestClaim = claimsNeedingReview?.[0];
  const hasAlerts = !!oldestOrder || !!oldestClaim;

  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-charcoal">Needs attention</h2>
      </div>

      {isLoading ? (
        <div className="mt-4 space-y-2.5">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-9 w-full animate-pulse rounded bg-surface-muted" />
          ))}
        </div>
      ) : !hasAlerts ? (
        <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-sm text-muted-fg">
          <CheckCircle2 size={28} className="opacity-30" />
          <p>All caught up.</p>
        </div>
      ) : (
        <div className="mt-2 divide-y divide-border">
          {ordersNeedingDecision?.length > 0 && (
            <Row
              dotClassName="bg-destructive"
              title={`${ordersNeedingDecision.length} new order${ordersNeedingDecision.length === 1 ? "" : "s"} need${ordersNeedingDecision.length === 1 ? "s" : ""} a decision`}
              subtitle={`Oldest: ${formatTime(oldestOrder.created_at)}`}
              badgeLabel="Urgent"
              badgeClassName="bg-destructive/10 text-destructive border-destructive/30"
              href="/business/orders"
            />
          )}
          {claimsNeedingReview?.length > 0 && (
            <Row
              dotClassName="bg-gold"
              title={`${claimsNeedingReview.length} claim${claimsNeedingReview.length === 1 ? "" : "s"} need${claimsNeedingReview.length === 1 ? "s" : ""} review`}
              subtitle={oldestClaim.expires_at ? `Oldest expires in ${minutesUntil(oldestClaim.expires_at)} min` : "Awaiting review"}
              badgeLabel="Open"
              badgeClassName="bg-gold/10 text-gold border-gold/30"
              href="/business/claims"
            />
          )}
        </div>
      )}

      <Link href="/business/claims" className="mt-3 flex items-center justify-end gap-1 text-xs font-medium text-gold hover:text-gold-hover">
        View all <ArrowRight size={12} />
      </Link>
    </div>
  );
}
