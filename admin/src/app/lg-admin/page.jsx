"use client";

/**
 * A real LocalGifts-only dashboard — reuses the exact same
 * `useDashboardStats()` call the classic /admin dashboard uses (same
 * backend aggregation, `admin.dashboard.service.js:getNeedsAttention()`),
 * just rendering only the LG-relevant slices of that one response. No
 * second stats computation.
 */
import Link from "next/link";
import {
  Sparkles, Gift, ShoppingCart, CheckCircle2, AlertTriangle,
  CreditCard, Tag, Banknote,
} from "lucide-react";
import { useDashboardStats } from "@/hooks/useDashboard";
import { useActionQueue } from "@/hooks/useActions";
import StatCard from "@/components/admin/StatCard";
import PageHeader from "@/components/admin/PageHeader";
import CalendarDateGapsBanner from "@/components/admin/CalendarDateGapsBanner";
import { cn } from "@/lib/utils";

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");

// Only the LG-relevant slice of the shared `needs_attention` response —
// same keys/hrefs the classic dashboard uses, just filtered to this
// portal's own scope (pointed at the /lg-admin equivalents of each page).
const ATTENTION_ITEMS = [
  { key: "onboarding_in_review", label: "Business applications to review", href: "/lg-admin/onboarding?status=in_review" },
  { key: "onboarding_awaiting_activation", label: "Businesses awaiting Go Live", href: "/lg-admin/onboarding?status=paid_awaiting_activation" },
  { key: "gift_reviews", label: "Gift reviews pending", href: "/lg-admin/gifts?tab=gift-reviews&status=pending" },
  { key: "profile_changes", label: "Profile changes pending", href: "/lg-admin/profile-changes" },
  { key: "gift_changes", label: "Gift changes pending", href: "/lg-admin/gift-changes" },
  { key: "lg_payouts_pending", label: "LocalGifts payouts pending", href: "/lg-admin/payouts?filter=pending" },
  { key: "lg_stuck_payments", label: "Payments stuck mid-processing", href: "/lg-admin/gifts?tab=attention" },
  { key: "lg_delivery_failed", label: "Gifts that failed to deliver", href: "/lg-admin/gifts?tab=deliveries&view=failed" },
  { key: "lg_payment_issues", label: "Failed/expired payments", href: "/lg-admin/gifts?tab=attention" },
];

function AttentionCard({ label, count, href, loading }) {
  const isClear = loading || (count ?? 0) === 0;
  return (
    <Link
      href={href}
      className={cn(
        "flex items-center justify-between gap-3 rounded-lg border p-3.5 transition-colors",
        isClear
          ? "border-border bg-surface hover:bg-surface-muted"
          : "border-destructive/25 bg-destructive/5 hover:bg-destructive/10"
      )}
    >
      <div className="min-w-0">
        <p className={cn("text-xs font-medium", isClear ? "text-muted-fg" : "text-destructive")}>{label}</p>
        {loading ? (
          <div className="mt-1.5 h-6 w-8 animate-pulse rounded bg-surface-muted" />
        ) : (
          <p className={cn("mt-0.5 text-xl font-bold", isClear ? "text-charcoal" : "text-destructive")}>{count}</p>
        )}
      </div>
      {!loading && (
        isClear
          ? <CheckCircle2 size={16} className="shrink-0 text-success" />
          : <AlertTriangle size={16} className="shrink-0 text-destructive" />
      )}
    </Link>
  );
}

export default function LgAdminDashboardPage() {
  const { data: stats, isLoading: loading } = useDashboardStats();
  const { data: actionQueue } = useActionQueue();

  const attentionTotal = stats?.needs_attention
    ? ATTENTION_ITEMS.reduce((sum, item) => sum + (stats.needs_attention[item.key] ?? 0), 0)
    : 0;

  return (
    <>
      <PageHeader title="LocalGifts" description="Live overview of the LocalGifts product" />

      <div className="space-y-8 p-6">
        {/* LG.pdf point 4 (30 Nov 2026): yearly calendar dates still to enter */}
        <CalendarDateGapsBanner />

        {actionQueue && (
          <Link
            href="/lg-admin/actions"
            data-testid="action-center-banner"
            className="flex items-center justify-between gap-4 rounded-lg border border-border bg-surface p-4 transition-colors hover:bg-surface-muted"
          >
            <div>
              <p className="text-sm font-semibold text-charcoal">
                {actionQueue.counts.total === 0
                  ? "No actions waiting for you"
                  : `${actionQueue.counts.total} action${actionQueue.counts.total === 1 ? "" : "s"} waiting for you`}
              </p>
              <p className="text-xs text-muted-fg">
                {actionQueue.counts.urgent > 0 ? `${actionQueue.counts.urgent} urgent. ` : ""}Open the Action Center to work through them, most urgent first.
              </p>
            </div>
            <span className="shrink-0 text-sm font-medium text-charcoal">Open Action Center →</span>
          </Link>
        )}

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-medium uppercase tracking-wider text-muted-fg">Needs Attention</h2>
            {!loading && attentionTotal > 0 && (
              <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-semibold text-destructive">
                {attentionTotal} item{attentionTotal !== 1 ? "s" : ""} need{attentionTotal === 1 ? "s" : ""} action
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {ATTENTION_ITEMS.map((item) => (
              <AttentionCard
                key={item.key}
                label={item.label}
                count={stats?.needs_attention?.[item.key]}
                href={item.href}
                loading={loading}
              />
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-fg">Overview</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Businesses LIVE" value={stats?.lg?.businesses_live} icon={Sparkles} loading={loading} href="/lg-admin/locations?status=live" />
            <StatCard label="Gifts Published" value={stats?.lg?.gifts_published} icon={Gift} loading={loading} accent="green" sub={stats ? `${stats.lg.gifts_total} total` : undefined} href="/lg-admin/gifts?tab=templates&status=published" />
            <StatCard label="Orders" value={stats?.lg?.purchases} icon={ShoppingCart} loading={loading} accent="green" href="/lg-admin/gifts" />
            <StatCard label="Gross sales" value={stats ? euros(stats.lg.revenue_cents) : undefined} icon={Banknote} loading={loading} accent="green" sub="All paid orders" href="/lg-admin/gifts" />
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-fg">Shortcuts</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="LG Cards" value={undefined} icon={CreditCard} loading={false} sub="Pricing & ledger" href="/lg-admin/lg-cards" />
            <StatCard label="Taxonomy" value={undefined} icon={Tag} loading={false} sub="Categories, preferences, occasions" href="/lg-admin/taxonomy" />
          </div>
        </section>
      </div>
    </>
  );
}
