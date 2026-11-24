"use client";

/**
 * Pre-launch QA fix (point 27, "Complete money flow") — a real toggle
 * between LocalsChoice and LocalGifts payouts on this one page/URL
 * (direct product request: "keep clear toggles so it's easy for admin to
 * toggle and see LocalsChoice only payouts request and LocalGifts only
 * request"), rather than a second admin page/route. Each side is its own
 * real list + detail dialog, backed by its own real backend (LC:
 * services/admin.payouts.service.js over `orders`; LG:
 * services/admin.lgPayouts.service.js over `gift_instances`) — bank
 * details (verification) are the one thing genuinely shared between them.
 */
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useUrlParam } from "@/hooks/useUrlParam";
import { usePayoutOverview, useLgPayoutOverview } from "@/hooks/usePayouts";
import PageHeader from "@/components/admin/PageHeader";
import PayoutDetailDialog from "@/components/admin/PayoutDetailDialog";
import LgPayoutDetailDialog from "@/components/admin/LgPayoutDetailDialog";
import { Input } from "@/components/ui/input";
import { formatCurrency, formatDateOnly } from "@/utils";

const VERIFICATION_STYLES = {
  missing: "border-border bg-surface-muted text-muted-fg",
  pending_review: "border-warning/30 bg-warning/10 text-warning",
  verified: "border-success/30 bg-success/10 text-success",
};
const VERIFICATION_LABELS = {
  missing: "Missing",
  pending_review: "Pending review",
  verified: "Verified",
};

function PayoutOverviewTable({ overview, isLoading, countLabel, onOpenDetail }) {
  return (
    <div className="rounded-lg border border-border bg-surface">
      <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
        <span>Business</span>
        <span className="hidden sm:block">Verification</span>
        <span className="hidden sm:block">Last payout</span>
        <span className="text-right">Payable</span>
      </div>

      <div className="divide-y divide-border">
        {isLoading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 px-5 py-4">
              <div className="space-y-1.5">
                <div className="h-3.5 w-32 animate-pulse rounded bg-surface-muted" />
                <div className="h-3 w-24 animate-pulse rounded bg-surface-muted" />
              </div>
              <div className="hidden h-5 w-20 animate-pulse rounded-full bg-surface-muted sm:block" />
              <div className="hidden h-3.5 w-24 animate-pulse rounded bg-surface-muted sm:block" />
              <div className="h-3.5 w-16 animate-pulse rounded bg-surface-muted justify-self-end" />
            </div>
          ))
        ) : !overview?.length ? (
          <p className="px-5 py-10 text-center text-sm text-muted-fg">No businesses found.</p>
        ) : (
          overview.map((v) => (
            <button
              key={v.partner_id}
              onClick={() => onOpenDetail(v.partner_id)}
              className="grid w-full cursor-pointer grid-cols-[1fr_auto_auto_auto] items-center gap-4 px-5 py-4 text-left hover:bg-surface-muted"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-charcoal">
                  {v.partner_name}
                  {v.pending_request_count > 0 && (
                    <span data-testid="payout-requested-badge" className="ml-2 inline-flex items-center rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning">
                      Payout requested · {formatCurrency(v.pending_request_cents)}
                    </span>
                  )}
                </p>
                <p className="truncate text-xs text-muted-fg">
                  {v.locations.length ? v.locations.join(", ") : "No locations"}
                  {countLabel ? ` · ${countLabel(v)}` : ""}
                </p>
              </div>

              <span
                className={`hidden shrink-0 items-center rounded-full border px-2.5 py-1 text-xs font-medium sm:inline-flex ${
                  VERIFICATION_STYLES[v.verification_status] ?? VERIFICATION_STYLES.missing
                }`}
              >
                {VERIFICATION_LABELS[v.verification_status] ?? "Missing"}
              </span>

              <span className="hidden text-xs text-muted-fg sm:block">
                {v.last_payout ? `${formatCurrency(v.last_payout.amount_cents)} · ${formatDateOnly(v.last_payout.paid_at)}` : "—"}
              </span>

              <span className="text-right text-sm font-semibold text-charcoal">{formatCurrency(v.payable_cents)}</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

// Direct user report (2026-10-05) — now that LocalGifts has its own
// dedicated portal (`/lg-admin`, which reuses this exact component with
// `lockProduct="lg"`), the classic /admin route defaults to LC-only with
// no toggle too — this page is a shared implementation, not a shared
// *view*; each shell locks to its own product by default.
export default function AdminPayoutsPage({ lockProduct = "lc" } = {}) {
  const [product, setProduct] = useState(lockProduct ?? "lc"); // 'lc' | 'lg' — the real toggle
  const [search, setSearch] = useState("");
  // ?filter=pending (dashboard card): only businesses with a payout waiting on Admin.
  const [pendingOnly, setPendingOnlyParam] = useUrlParam("filter", "");
  const showPendingOnly = pendingOnly === "pending";
  // ?partner=<id> (Action Center "Handle") opens that business's payout dialog straight away (LocalGifts side only).
  const partnerParam = useSearchParams().get("partner");
  const [selectedPartnerId, setSelectedPartnerId] = useState(lockProduct === "lg" ? partnerParam : null);
  const [modalOpen, setModalOpen] = useState(lockProduct === "lg" && !!partnerParam);

  const { data: lcOverview, isLoading: lcLoading } = usePayoutOverview(search ? { search } : {});
  const { data: lgOverview, isLoading: lgLoading } = useLgPayoutOverview(search ? { search } : {});

  const openDetail = (partnerId) => {
    setSelectedPartnerId(partnerId);
    setModalOpen(true);
  };

  // Switching products while a detail dialog is open would otherwise open
  // the WRONG dialog for a partner_id that means something different in
  // each list's own context — close it, same as changing search does
  // implicitly by re-filtering the list underneath it.
  function switchProduct(next) {
    setProduct(next);
    setModalOpen(false);
    setSelectedPartnerId(null);
  }

  return (
    <>
      <PageHeader title="Payouts" description="Business payout details and manual payout batches" />

      <div className="p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
          {!lockProduct && (
            <div className="inline-flex rounded-lg border border-border bg-surface p-1">
              <button
                type="button"
                onClick={() => switchProduct("lc")}
                className={`cursor-pointer rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  product === "lc" ? "bg-gold text-black" : "text-muted-fg hover:text-charcoal"
                }`}
              >
                LocalsChoice
              </button>
              <button
                type="button"
                onClick={() => switchProduct("lg")}
                className={`cursor-pointer rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  product === "lg" ? "bg-gold text-black" : "text-muted-fg hover:text-charcoal"
                }`}
              >
                LocalGifts
              </button>
            </div>
          )}
          {product === "lg" && (
            <button
              type="button"
              onClick={() => setPendingOnlyParam(showPendingOnly ? "" : "pending")}
              aria-pressed={showPendingOnly}
              className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                showPendingOnly ? "border-gold bg-gold/15 text-charcoal" : "border-border text-muted-fg hover:text-charcoal"
              }`}
            >
              {showPendingOnly ? "Showing: payouts awaiting action ✕" : "Only payouts awaiting action"}
            </button>
          )}
          </div>
          <Input
            placeholder="Search business name or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full sm:max-w-sm"
          />
        </div>

        {product === "lc" ? (
          <PayoutOverviewTable overview={lcOverview} isLoading={lcLoading} onOpenDetail={openDetail} />
        ) : (
          <PayoutOverviewTable
            overview={showPendingOnly ? (lgOverview ?? []).filter((v) => (v.pending_batch_count ?? 0) > 0 || (v.pending_request_count ?? 0) > 0) : lgOverview}
            isLoading={lgLoading}
            onOpenDetail={openDetail}
            countLabel={(v) => `${v.gift_count ?? 0} redeemed Gift${v.gift_count === 1 ? "" : "s"} payable`}
          />
        )}
      </div>

      {product === "lc" ? (
        <PayoutDetailDialog partnerId={selectedPartnerId} open={modalOpen} onOpenChange={setModalOpen} />
      ) : (
        <LgPayoutDetailDialog partnerId={selectedPartnerId} open={modalOpen} onOpenChange={setModalOpen} />
      )}
    </>
  );
}
