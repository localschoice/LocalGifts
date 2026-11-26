"use client";

import { useEffect, useState, Fragment } from "react";
import { useUrlParam } from "@/hooks/useUrlParam";
import { getAdminBasePath } from "@/lib/adminPortal";
import { PaymentBadge, RedemptionBadge, PAYMENT_STATUS, REDEMPTION_STATUS } from "@/components/admin/OrderStatusBadges";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Search, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Loader2, AlertTriangle, Banknote, TrendingDown, ShoppingBag, CheckCircle2 } from "lucide-react";
import { useLgInstances, useLgGiftTemplates, useLgAttention, useLgDeliveries, useLgReviews, useLgGiftReviews, useHideLgReview, useUnhideLgReview, useRetryStuckLgPayment, useLgFinancialOverview } from "@/hooks/useLg";
import PageHeader from "@/components/admin/PageHeader";
import LgInstanceDetailSheet from "@/components/admin/LgInstanceDetailSheet";
import { DELIVERY_STATUS_LABEL, DELIVERY_STATUS_STYLE, formatDateTime } from "@/components/admin/GiftJourneyPanels";
import GiftReviewDetailSheet from "@/components/admin/GiftReviewDetailSheet";
import { offerReferenceState } from "@/lib/voucherTheme";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { formatDate } from "@/utils";

const PAGE_SIZE = 20;

const GIFT_REVIEW_STATUS_LABEL = {
  pending: "Pending review",
  approved: "Approved",
  rejected: "Changes requested",
};

const GIFT_STATUS_STYLE = {
  draft: "bg-muted text-muted-fg border-border",
  published: "bg-success/10 text-success border-success/20",
  paused: "bg-gold/10 text-gold border-gold/30",
};

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");

// Onboarding Admin (Track 04, TASK 6) — the tabs on this page had no URL
// sync at all before this (confirmed — `defaultValue="instances"`, no
// controlled `value`), so a nav link could reach `/admin/lg` but never
// land directly ON a specific tab. Minimal, real addition: not a rebuild
// of the tab UI itself, just a controlled `value` synced with `?tab=`.
const VALID_TABS = ["instances", "templates", "attention", "deliveries", "reviews", "gift-reviews"];

// ─── Instances tab ──────────────────────────────────────────────────────────

function InstancesTab({ onOpenDetail }) {
  const [search, setSearch] = useState("");
  // Payment and redemption are two separate filters (client review 2023-10-26).
  const [paymentStatus, setPaymentStatus] = useUrlParam("payment", "");
  const [redemptionStatus, setRedemptionStatus] = useUrlParam("redemption", "");
  const [page, setPage] = useState(1);

  const params = {
    limit: PAGE_SIZE,
    page,
    ...(search && { search }),
    ...(paymentStatus && { payment_status: paymentStatus }),
    ...(redemptionStatus && { redemption_status: redemptionStatus }),
  };

  const { data, isLoading } = useLgInstances(params);
  const instances = data?.instances ?? [];
  const total = data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-48">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-fg" />
          <Input
            placeholder="Search by buyer/recipient email or gift ID…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-8"
          />
        </div>
        <Select value={paymentStatus || "all"} onValueChange={(v) => { setPaymentStatus(v === "all" ? "" : v); setPage(1); }}>
          <SelectTrigger className="w-48 cursor-pointer" aria-label="Payment status">
            <SelectValue placeholder="All payments" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All payments</SelectItem>
            {["paid", "partially_refunded", "refunded"].map((v) => <SelectItem key={v} value={v}>{PAYMENT_STATUS[v].label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={redemptionStatus || "all"} onValueChange={(v) => { setRedemptionStatus(v === "all" ? "" : v); setPage(1); }}>
          <SelectTrigger className="w-52 cursor-pointer" aria-label="Redemption status">
            <SelectValue placeholder="All redemptions" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All redemptions</SelectItem>
            {Object.keys(REDEMPTION_STATUS).map((v) => <SelectItem key={v} value={v}>{REDEMPTION_STATUS[v].label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border border-border bg-surface">
        <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
          <span>Gift</span>
          <span className="hidden sm:block">Price</span>
          <span className="hidden sm:block">Created</span>
          <span>Payment · Redemption</span>
        </div>
        <div className="divide-y divide-border">
          {isLoading ? (
            Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 px-5 py-3.5">
                <div className="h-3.5 w-40 animate-pulse rounded bg-surface-muted" />
                <div className="hidden h-3.5 w-14 animate-pulse rounded bg-surface-muted sm:block" />
                <div className="hidden h-3.5 w-20 animate-pulse rounded bg-surface-muted sm:block" />
                <div className="h-5 w-20 animate-pulse rounded-full bg-surface-muted" />
              </div>
            ))
          ) : instances.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted-fg">No gift instances found.</p>
          ) : (
            instances.map((i) => (
              <button
                key={i.id}
                onClick={() => onOpenDetail(i.id)}
                className="grid w-full grid-cols-[1fr_auto_auto_auto] items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-surface-muted cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-sm text-charcoal">{i.gift?.title_en || i.gift?.title_nl}</span>
                  <p className="truncate text-xs text-muted-fg">
                    {i.location?.name} · <span className="font-mono">{i.gift_id_public}</span> · {i.is_gift ? (i.recipient_email ?? "gift") : i.buyer_email}
                  </p>
                </div>
                <span className="hidden text-xs text-muted-fg sm:block">{euros(i.price_paid_cents)}</span>
                <span className="hidden text-xs text-muted-fg sm:block">{formatDate(i.created_at)}</span>
                <span className="flex flex-col items-end gap-1 sm:flex-row sm:items-center">
                  <PaymentBadge status={i.payment_status} />
                  <RedemptionBadge status={i.redemption_status} />
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      {!isLoading && total > PAGE_SIZE && (
        <div className="flex items-center justify-between text-sm text-muted-fg">
          <span>Page {page} of {lastPage}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="cursor-pointer">
              <ChevronLeft size={15} /> Prev
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(lastPage, p + 1))} disabled={page === lastPage} className="cursor-pointer">
              Next <ChevronRight size={15} />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Gift templates tab ─────────────────────────────────────────────────────

function TemplatesTab() {
  const giftBase = `${getAdminBasePath(usePathname())}/give/gifts`;
  const [statusFilter, setStatusFilter] = useUrlParam("status", ""); // ?status=published from the dashboard
  const [page, setPage] = useState(1);
  // Status is filtered server-side, and the list is paged: it used to load only the
  // first 50 gifts, so any gift beyond that was invisible here.
  const { data, isLoading } = useLgGiftTemplates({ limit: 50, page, ...(statusFilter && { status: statusFilter }) });
  const gifts = data?.gifts ?? [];
  const lastPage = Math.max(1, Math.ceil((data?.total ?? 0) / 50));

  if (isLoading) return <div className="flex items-center justify-center p-16"><Loader2 className="animate-spin text-muted-fg" size={24} /></div>;
  return (
    <div className="space-y-4">
    <Select value={statusFilter || "all"} onValueChange={(v) => { setStatusFilter(v === "all" ? "" : v); setPage(1); }}>
      <SelectTrigger className="w-44 cursor-pointer"><SelectValue placeholder="All statuses" /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All statuses</SelectItem>
        <SelectItem value="published">Published</SelectItem>
        <SelectItem value="draft">Draft</SelectItem>
        <SelectItem value="paused">Paused</SelectItem>
      </SelectContent>
    </Select>
    {!gifts.length && <p className="px-5 py-10 text-center text-sm text-muted-fg">{statusFilter ? `No ${statusFilter} gifts.` : "No gifts created yet."}</p>}
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-surface-muted text-xs font-medium uppercase tracking-wide text-muted-fg">
            <th className="px-4 py-3">Gift</th>
            <th className="px-4 py-3">Location</th>
            <th className="px-4 py-3">Category</th>
            <th className="px-4 py-3">Price</th>
            <th className="px-4 py-3">Sold</th>
            <th className="px-4 py-3">Status</th>
          </tr>
        </thead>
        <tbody>
          {gifts.map((g) => (
            <tr key={g.id} className="border-b border-border last:border-0 hover:bg-surface-muted/60">
              <td className="px-4 py-3 font-medium text-charcoal">
                <Link href={`${giftBase}/${g.id}`} className="underline-offset-2 hover:underline" data-testid="gift-row-link">{g.title_en || g.title_nl}</Link>
              </td>
              <td className="px-4 py-3 text-muted-fg">{g.location?.name}</td>
              <td className="px-4 py-3 text-muted-fg">{g.category}</td>
              <td className="px-4 py-3 text-muted-fg">{euros(g.price_cents)}</td>
              <td className="px-4 py-3 text-muted-fg">{g.quantity_sold}{g.quantity_limit ? ` / ${g.quantity_limit}` : ""}</td>
              <td className="px-4 py-3">
                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${GIFT_STATUS_STYLE[g.status] ?? ""}`}>
                  {g.status}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {lastPage > 1 && (
      <div className="flex items-center justify-between text-sm text-muted-fg">
        <span>Page {page} of {lastPage}</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>Prev</Button>
          <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(lastPage, p + 1))} disabled={page === lastPage}>Next</Button>
        </div>
      </div>
    )}
    </div>
  );
}

// ─── Deliveries tab (LocalGifts 1.0 section 14: monitor scheduled deliveries, failures, cancellations) ──────────────────────────────────

const DELIVERY_VIEWS = [
  { key: "upcoming", label: "Upcoming", summary: "upcoming" },
  { key: "overdue", label: "Overdue", summary: "overdue" },
  { key: "failed", label: "Failed", summary: "failed" },
  { key: "cancelled", label: "Cancelled", summary: "cancelled_30d" },
  { key: "recent", label: "Recent (30 days)", summary: null },
];

function DeliveriesTab({ onOpenDetail }) {
  const [view, setView] = useUrlParam("view", "upcoming"); // ?view=failed from the dashboard
  const [page, setPage] = useState(1);
  const { data, isLoading } = useLgDeliveries({ view, page, limit: 25 });
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / 25));
  const select = (key) => { setView(key); setPage(1); };

  return (
    <div className="space-y-4" data-testid="deliveries-tab">
      <p className="text-xs text-muted-fg">
        Every gift delivery in one place. <strong>Overdue</strong> = a scheduled delivery more than {data?.overdue_after_minutes ?? 15} minutes past its time that has not gone out:
        the delivery job is not picking it up. Open a row to resend or correct the address.
      </p>
      <div className="flex flex-wrap gap-2">
        {DELIVERY_VIEWS.map((v) => {
          const count = v.summary ? data?.summary?.[v.summary] : null;
          const alert = (v.key === "overdue" || v.key === "failed") && count > 0;
          return (
            <button
              key={v.key}
              type="button"
              onClick={() => select(v.key)}
              data-testid={`deliveries-view-${v.key}`}
              className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${view === v.key ? "border-charcoal bg-charcoal text-white" : alert ? "border-destructive/40 bg-destructive/5 text-destructive" : "border-border bg-surface text-charcoal hover:bg-surface-muted"}`}
            >
              {v.label}{count != null ? ` · ${count}` : ""}
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center p-16"><Loader2 className="animate-spin text-muted-fg" size={24} /></div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-surface-muted text-left text-xs uppercase tracking-wide text-muted-fg">
              <tr>
                <th className="px-3 py-2.5">Gift</th>
                <th className="px-3 py-2.5">Recipient</th>
                <th className="px-3 py-2.5">Method</th>
                <th className="px-3 py-2.5">Due / sent</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Attempts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(data?.deliveries ?? []).map((d) => (
                <tr key={d.id} onClick={() => onOpenDetail(d.id)} className="cursor-pointer hover:bg-surface-muted/50" data-testid="delivery-row">
                  <td className="px-3 py-2.5">
                    <p className="font-medium text-charcoal">{d.gift?.title_en || d.gift?.title_nl}</p>
                    <p className="text-xs text-muted-fg">{d.location?.name}</p>
                  </td>
                  <td className="px-3 py-2.5 text-xs text-muted-fg">
                    <p>{d.recipient_name ?? "—"}</p>
                    <p className="break-all">{d.recipient_email ?? (d.delivery_mode === "share" ? "shared as a link" : "—")}</p>
                  </td>
                  <td className="px-3 py-2.5 text-xs text-muted-fg">{d.delivery_mode}</td>
                  <td className="px-3 py-2.5 text-xs text-muted-fg">
                    {d.delivery_status === "scheduled" || d.delivery_status === "cancelled" || d.delivery_status === "delivery_failed" && d.scheduled_at
                      ? formatDateTime(d.scheduled_at)
                      : d.delivered_at ? formatDateTime(d.delivered_at) : "—"}
                    {d.overdue && <p className="font-medium text-destructive">Overdue</p>}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${DELIVERY_STATUS_STYLE[d.delivery_status] ?? "bg-muted text-muted-fg border-border"}`}>
                      {DELIVERY_STATUS_LABEL[d.delivery_status] ?? d.status}
                    </span>
                    {d.delivery_last_error && <p className="mt-1 max-w-[220px] truncate text-[11px] text-destructive" title={d.delivery_last_error}>{d.delivery_last_error}</p>}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-muted-fg">{d.delivery_attempts ?? 0}</td>
                </tr>
              ))}
              {(data?.deliveries ?? []).length === 0 && (
                <tr><td colSpan={6} className="px-3 py-8 text-center text-sm text-muted-fg" data-testid="deliveries-empty">Nothing here.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs text-muted-fg">
          <Button size="sm" variant="outline" className="cursor-pointer" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft size={13} /></Button>
          <span>Page {page} / {totalPages}</span>
          <Button size="sm" variant="outline" className="cursor-pointer" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}><ChevronRight size={13} /></Button>
        </div>
      )}
    </div>
  );
}

// ─── Attention tab ──────────────────────────────────────────────────────────

function AttentionSection({ title, items, renderRow, emptyLabel }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <p className="mb-3 text-sm font-semibold text-charcoal">{title} {items.length > 0 && <span className="text-destructive">({items.length})</span>}</p>
      {items.length === 0 ? (
        <p className="text-xs text-muted-fg">{emptyLabel}</p>
      ) : (
        <div className="divide-y divide-border">{items.map(renderRow)}</div>
      )}
    </div>
  );
}

function AttentionTab({ onOpenDetail }) {
  const { data, isLoading } = useLgAttention();
  const retryMutation = useRetryStuckLgPayment();
  const [retryingId, setRetryingId] = useState(null);
  const [retryError, setRetryError] = useState(null);

  function handleRetry(id) {
    setRetryError(null);
    setRetryingId(id);
    retryMutation.mutate(id, {
      onSuccess: () => setRetryingId(null),
      onError: (err) => { setRetryingId(null); setRetryError({ id, message: err?.data?.message || err?.message || "Retry failed" }); },
    });
  }

  if (isLoading) return <div className="flex items-center justify-center p-16"><Loader2 className="animate-spin text-muted-fg" size={24} /></div>;

  return (
    <div className="space-y-4">
      {/* Point 30 ("Post-payment failure recovery") — a Mollie-confirmed-
          paid LG Gift payment whose post-payment processing threw
          (migration 156, controllers/lg.webhook.controller.js:
          processPaidLgGiftPurchase). Real money moved with nothing to show
          for it until this — the Retry button re-runs the exact same
          processing function against the real, current data. */}
      <div className="rounded-lg border border-border bg-surface p-4">
        <p className="mb-3 text-sm font-semibold text-charcoal">
          Stuck LG payments {data?.stuck_lg_payments?.length > 0 && <span className="text-destructive">({data.stuck_lg_payments.length})</span>}
        </p>
        {!data?.stuck_lg_payments?.length ? (
          <p className="text-xs text-muted-fg">No stuck payments.</p>
        ) : (
          <div className="divide-y divide-border">
            {data.stuck_lg_payments.map((p) => (
              <div key={p.id} className="space-y-1 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span>{p.customer_email} — {euros(p.amount_cents)}</span>
                  <Button
                    type="button" size="sm" variant="outline" className="cursor-pointer shrink-0"
                    disabled={retryingId === p.id}
                    onClick={() => handleRetry(p.id)}
                  >
                    {retryingId === p.id ? "Retrying…" : "Retry"}
                  </Button>
                </div>
                <p className="text-muted-fg">
                  Failed {formatDate(p.lg_processing_failed_at)} · {p.lg_processing_attempts} attempt(s) · {p.lg_processing_error}
                </p>
                {retryError?.id === p.id && (
                  <p className="text-destructive">Retry failed: {retryError.message}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {/* Direct user request — Delivery failed right after Stuck LG
          payments: a paid, undelivered gift is a real-money issue (a
          customer paid and has nothing to show for it), and now has a real
          fix (Resend / Correct & resend / Notify sender) one click away. */}
      <AttentionSection
        title="Delivery failed"
        items={data?.delivery_failed ?? []}
        emptyLabel="No failed deliveries."
        renderRow={(d) => (
          // Click through to the instance's own detail sheet, where "Resend
          // delivery" (with a real recipient-email correction field) and
          // "Notify sender" already live. Previously this row was static
          // text with no path from "here's the problem" to "here's the fix."
          <button
            key={d.id}
            type="button"
            onClick={() => onOpenDetail(d.id)}
            className="flex w-full items-center justify-between py-2 text-left text-xs cursor-pointer hover:text-charcoal"
          >
            <span className="font-mono">{d.gift_id_public}</span>
            <span className="text-muted-fg">{d.location?.name} · {d.recipient_email} · {d.delivery_attempts} attempt(s)</span>
          </button>
        )}
      />
      {/* Voucher Strategy 1.0, spec section 7: a Gift locked by a refund that has not finished, or failed. It stays unredeemable until resolved in its detail sheet. */}
      <AttentionSection
        title="Refund locks"
        items={data?.refund_locks ?? []}
        emptyLabel="No locked refunds."
        renderRow={(r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => onOpenDetail(r.id)}
            className="flex w-full items-center justify-between py-2 text-left text-xs cursor-pointer hover:text-charcoal"
          >
            <span className="font-mono">{r.gift_id_public}</span>
            <span className={r.refund_lock === "failed" ? "text-destructive" : "text-muted-fg"}>
              {r.location?.name} · {r.refund_lock === "failed" ? "Refund failed" : "Refund pending"} · {formatDate(r.refund_locked_at)}
            </span>
          </button>
        )}
      />
      <AttentionSection
        title="Payment issues"
        items={data?.payment_issues ?? []}
        emptyLabel="No payment issues."
        renderRow={(p) => (
          <div key={p.id} className="flex items-center justify-between py-2 text-xs">
            <span>{p.customer_email} — {euros(p.amount_cents)}</span>
            <span className="text-muted-fg">{p.status} · {formatDate(p.created_at)}</span>
          </div>
        )}
      />
      <AttentionSection
        title="Rejected redemptions"
        items={data?.rejected_redemptions ?? []}
        emptyLabel="No rejected redemptions."
        renderRow={(r) => (
          <div key={r.id} className="flex items-center justify-between py-2 text-xs">
            <span>{r.reject_reason}</span>
            <span className="text-muted-fg">{r.location?.name} · {formatDate(r.redeemed_at)}</span>
          </div>
        )}
      />
    </div>
  );
}

// ─── Reviews tab ────────────────────────────────────────────────────────────

function ReviewsTab() {
  const { data, isLoading } = useLgReviews({ limit: 50 });
  const reviews = data?.reviews ?? [];
  // Direct user request (2026-09-15) — a toggle to read the full comment
  // instead of the 2-line-clamped preview: expanding replaces the row's
  // own cells with one full-width row holding the complete text, rather
  // than an absolute-positioned overlay (simpler, no z-index/clipping
  // fight with the table's own `overflow-x-auto` wrapper, and it pushes
  // the rows below down instead of covering them).
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const toggleExpanded = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  // Point 42 ("Review attribution + moderation") — a real hide/unhide
  // action so Admin can handle obvious abuse/spam, not just read the list.
  const [hideTarget, setHideTarget] = useState(null); // the review row being hidden, or null
  const [hideReason, setHideReason] = useState("");
  const hideMutation = useHideLgReview();
  const unhideMutation = useUnhideLgReview();

  function submitHide(e) {
    e.preventDefault();
    if (!hideTarget || !hideReason.trim()) return;
    hideMutation.mutate({ id: hideTarget.id, reason: hideReason.trim() }, {
      onSuccess: () => { setHideTarget(null); setHideReason(""); },
    });
  }

  if (isLoading) return <div className="flex items-center justify-center p-16"><Loader2 className="animate-spin text-muted-fg" size={24} /></div>;
  if (!reviews.length) return <p className="px-5 py-10 text-center text-sm text-muted-fg">No reviews yet.</p>;

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-surface-muted text-xs font-medium uppercase tracking-wide text-muted-fg">
            <th className="px-4 py-3">Gift</th>
            <th className="px-4 py-3">Location</th>
            <th className="px-4 py-3">Overall</th>
            <th className="px-4 py-3">Recommend</th>
            {/* Direct user bug fix (2026-09-15): the customer's written
                comment (`gift_reviews.comment`, migration 129) was already
                collected and stored, but this table never selected or
                rendered it — a real, submitted review text was invisible
                here even though it existed in the database. */}
            <th className="px-4 py-3">Comment</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3">Moderation</th>
          </tr>
        </thead>
        <tbody>
          {reviews.map((r) => {
            const isExpanded = expandedIds.has(r.id);
            const isHidden = !!r.hidden_at;
            return (
              // Fragment (not shorthand `<>`) — this is a keyed list item
              // inside `.map()`, and shorthand fragment syntax can't take a
              // `key` prop; needed here since each iteration renders TWO
              // sibling `<tr>`s (the row itself + its optional expanded row).
              <Fragment key={r.id}>
                <tr className={`border-b border-border last:border-0 hover:bg-surface-muted/60 ${isHidden ? "opacity-60" : ""}`}>
                  <td className="px-4 py-3 font-medium text-charcoal">{r.gift_instance?.gift?.title_en || r.gift_instance?.gift?.title_nl}</td>
                  <td className="px-4 py-3 text-muted-fg">{r.location?.name}</td>
                  <td className="px-4 py-3 text-muted-fg">{r.overall_rating != null ? `${r.overall_rating}/5` : "—"}</td>
                  <td className="px-4 py-3 text-muted-fg">{r.would_recommend == null ? "—" : r.would_recommend ? "Yes" : "No"}</td>
                  {/* `w-64` (a fixed width, not just max-w) + `break-words` —
                      the table has no `table-layout: fixed`, so a `max-w-*`
                      alone doesn't reliably cap an auto-layout column, and a
                      review with no spaces (a pasted URL, etc.) could still
                      force this cell — and the whole row — wider than intended.
                      `line-clamp-2` alone doesn't stop that: it clips vertical
                      overflow, not horizontal. This combination keeps the
                      column width fixed regardless of comment content. */}
                  <td className="w-64 px-4 py-3 text-muted-fg">
                    {r.comment ? (
                      <button
                        type="button"
                        onClick={() => toggleExpanded(r.id)}
                        className="flex w-full cursor-pointer items-start gap-1.5 text-left"
                        title={isExpanded ? "Collapse" : "Show full review"}
                      >
                        {!isExpanded && <p className="line-clamp-2 break-words whitespace-pre-wrap">{r.comment}</p>}
                        {isExpanded ? <ChevronUp className="mt-0.5 size-3.5 shrink-0 text-muted-fg" aria-hidden="true" /> : <ChevronDown className="mt-0.5 size-3.5 shrink-0 text-muted-fg" aria-hidden="true" />}
                      </button>
                    ) : "—"}
                  </td>
                  <td className="px-4 py-3 text-muted-fg">{r.submitted_at ? formatDate(r.submitted_at) : "Invite sent"}</td>
                  <td className="px-4 py-3">
                    {isHidden ? (
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center rounded-full border border-destructive/20 bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive" title={r.hidden_reason ?? ""}>
                          Hidden
                        </span>
                        <Button
                          type="button" variant="outline" size="sm" className="cursor-pointer"
                          disabled={unhideMutation.isPending}
                          onClick={() => unhideMutation.mutate(r.id)}
                        >
                          Unhide
                        </Button>
                      </div>
                    ) : r.submitted_at ? (
                      <Button
                        type="button" variant="outline" size="sm" className="cursor-pointer text-destructive hover:text-destructive"
                        onClick={() => { setHideTarget(r); setHideReason(""); }}
                      >
                        Hide
                      </Button>
                    ) : "—"}
                  </td>
                </tr>
                {/* Direct user request (2026-09-15) — "show the full review
                    ... or replace the whole row with the review only":
                    picked the full-row replacement over an absolute
                    overlay, since an overlay would need its own z-index/
                    clipping handling against this table's own
                    `overflow-x-auto` wrapper, and a pushed-down row reads
                    more naturally as "expanded detail" than a floating
                    popover would here. */}
                {isExpanded && (
                  <tr className="border-b border-border bg-surface-muted/40 last:border-0">
                    <td colSpan={7} className="px-4 py-3 text-sm whitespace-pre-wrap text-charcoal">{r.comment}</td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>

      {/* Point 42 — hide requires a real reason, same "moderation needs a
          reason" posture the Reject/Request-changes dialogs elsewhere in
          this admin already use. */}
      <Dialog open={!!hideTarget} onOpenChange={(open) => { if (!open) { setHideTarget(null); setHideReason(""); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Hide this review</DialogTitle>
          <form onSubmit={submitHide} className="space-y-3">
            <p className="text-sm text-muted-fg">
              Hiding removes this review from the Business&apos;s public page, merchant Reviews list, and rating averages. It stays visible here, flagged, and reversible.
            </p>
            <textarea
              autoFocus
              value={hideReason}
              onChange={(e) => setHideReason(e.target.value)}
              placeholder="Reason (required) — e.g. spam, abusive language, unrelated content"
              rows={3}
              className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-gold/40"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" className="cursor-pointer" onClick={() => { setHideTarget(null); setHideReason(""); }}>
                Cancel
              </Button>
              <Button
                type="submit" size="sm"
                className="cursor-pointer bg-destructive text-white hover:bg-destructive/90"
                disabled={!hideReason.trim() || hideMutation.isPending}
              >
                {hideMutation.isPending ? "Hiding…" : "Hide review"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Gift Reviews tab (TASK 37, Phase 8 part 4) ────────────────────────────

const GIFT_REVIEW_STATUS_STYLE = {
  pending:  "bg-yellow-50 text-yellow-700 border-yellow-200",
  approved: "bg-green-50  text-green-700  border-green-200",
  rejected: "bg-amber-50  text-amber-700  border-amber-200",
};

function GiftReviewsTab({ onOpenDetail }) {
  const [statusParam, setStatusParam] = useUrlParam("status", "pending");
  const status = statusParam === "all" ? "" : statusParam;
  const setStatus = (v) => setStatusParam(v === "" ? "all" : v);
  const { data, isLoading } = useLgGiftReviews({ limit: 50, ...(status && { status }) });
  const reviews = data?.reviews ?? [];

  // ?review=<id> (Action Center "Handle"): open that exact review once, then drop the param.
  const [reviewParam, setReviewParam] = useUrlParam("review", "");
  const deepLinked = reviewParam ? reviews.find((r) => r.id === reviewParam) : null;
  useEffect(() => {
    if (!reviewParam || isLoading) return;
    if (deepLinked) onOpenDetail(deepLinked);
    setReviewParam("");
  }, [reviewParam, isLoading, deepLinked, onOpenDetail, setReviewParam]);

  return (
    <div className="space-y-4">
      <Select value={status || "all"} onValueChange={(v) => setStatus(v === "all" ? "" : v)}>
        <SelectTrigger className="w-40 cursor-pointer">
          <SelectValue placeholder="All statuses" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="pending">Pending review</SelectItem>
          <SelectItem value="approved">Approved</SelectItem>
          <SelectItem value="rejected">Changes requested</SelectItem>
          <SelectItem value="all">All statuses</SelectItem>
        </SelectContent>
      </Select>

      {isLoading ? (
        <div className="flex items-center justify-center p-16"><Loader2 className="animate-spin text-muted-fg" size={24} /></div>
      ) : !reviews.length ? (
        <p className="px-5 py-10 text-center text-sm text-muted-fg">{status === "rejected" ? "No Gift reviews with changes requested." : `No ${status || ""} Gift reviews.`}</p>
      ) : (
        <div className="rounded-lg border border-border bg-surface">
          <div className="grid grid-cols-[1fr_1fr_auto_auto] items-center gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span>Gift</span>
            <span className="hidden sm:block">Business / Location</span>
            <span className="hidden sm:block">Submitted</span>
            <span>Status</span>
          </div>
          <div className="divide-y divide-border">
            {reviews.map((r) => (
              <button
                key={r.id}
                onClick={() => onOpenDetail(r)}
                className="grid w-full grid-cols-[1fr_1fr_auto_auto] items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-surface-muted cursor-pointer"
              >
                <span className="flex min-w-0 items-center gap-1.5 truncate text-sm text-charcoal">
                  {r.escalation_reason && (
                    <span title="Business re-check needed" className="shrink-0">
                      <AlertTriangle className="size-3.5 text-amber-600" aria-hidden="true" />
                    </span>
                  )}
                  {r.gift?.title_en || r.gift?.title_nl}
                  {r.status === "pending" && r.gift?.type === "offer" && !offerReferenceState(r.gift).ok && (
                    <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">t.w.v. to verify</span>
                  )}
                </span>
                <span className="hidden truncate text-xs text-muted-fg sm:block">{r.partner?.name} · {r.location?.name}</span>
                <span className="hidden text-xs text-muted-fg sm:block">{formatDate(r.requested_at)}</span>
                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${GIFT_REVIEW_STATUS_STYLE[r.status] ?? ""}`}>
                  {GIFT_REVIEW_STATUS_LABEL[r.status] ?? r.status}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Financial Overview Panel (Critical Blocker #1) ────────────────────────
// Shows the same four financial pillars Business sees, side-by-side, so
// Admin can always verify the two dashboards show the same financial reality.
// Source: GET /api/admin/lg/financial-overview — single authoritative endpoint.

function FinancialOverviewPanel() {
  const { data, isLoading } = useLgFinancialOverview();

  const stats = [
    {
      label: "Payments received",
      value: euros(data?.payments_received_cents),
      sub: data?.refunded_cents > 0 ? `− ${euros(data.refunded_cents)} refunded` : null,
      icon: Banknote,
      color: "text-success",
      bg: "bg-success/10",
    },
    {
      label: "Value redeemed",
      value: euros(data?.value_redeemed_cents),
      sub: "Consumed at venues",
      icon: ShoppingBag,
      color: "text-gold",
      bg: "bg-gold/10",
    },
    {
      label: "Currently payable",
      value: euros(data?.payable_cents),
      sub: "Redeemed, not yet batched",
      icon: TrendingDown,
      color: "text-charcoal",
      bg: "bg-surface-muted",
    },
    {
      label: "Payouts completed",
      value: euros(data?.payouts_completed_cents),
      sub: "Physically transferred",
      icon: CheckCircle2,
      color: "text-success",
      bg: "bg-success/10",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      {stats.map((s) => (
        <div key={s.label} className="rounded-lg border border-border bg-surface p-4">
          <div className={`mb-2 flex size-8 items-center justify-center rounded-full ${s.bg}`}>
            <s.icon size={16} className={s.color} />
          </div>
          <p className="text-xs font-medium text-muted-fg">{s.label}</p>
          {isLoading ? (
            <div className="mt-1 h-6 w-20 animate-pulse rounded bg-surface-muted" />
          ) : (
            <p className="mt-0.5 text-xl font-bold text-charcoal">{s.value}</p>
          )}
          {s.sub && <p className="mt-0.5 text-xs text-muted-fg">{s.sub}</p>}
        </div>
      ))}
    </div>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────────

export default function AdminLocalgiftsPage() {
  const router = useRouter();
  // This page is reused verbatim at /lg-admin/gifts (a different last
  // segment than /admin/lg) — tab switches used to always rewrite the URL
  // to /admin/lg regardless, bouncing an /lg-admin visitor out of the
  // portal on the very first click.
  const pathname = usePathname();
  const pageHref = pathname.startsWith("/lg-admin") ? "/lg-admin/gifts" : "/admin/lg";
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab = VALID_TABS.includes(tabParam) ? tabParam : "instances";

  function setActiveTab(next) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("status"); // per-tab filters never leak into another tab
    params.delete("instance");
    params.delete("review");
    params.delete("payment");
    params.delete("redemption");
    params.delete("view");
    if (next === "instances") params.delete("tab"); // the real default — no need to clutter the URL
    else params.set("tab", next);
    const qs = params.toString();
    router.replace(`${pageHref}${qs ? `?${qs}` : ""}`, { scroll: false });
  }

  // The open order (?instance=) lives in the URL so the Action Center - and any link - can open the exact record.
  const [selectedId, setSelectedId] = useUrlParam("instance", "");
  const sheetOpen = !!selectedId;
  const { data: attention } = useLgAttention();
  const { data: deliveries } = useLgDeliveries({ view: "overdue", page: 1, limit: 1 }); // only for the alert dot on the tab

  // TASK 37 — separate sheet/selection state from the Instances tab's own
  // (a Gift review row and a Gift instance row are different entities with
  // different detail sheets).
  const [selectedGiftReview, setSelectedGiftReview] = useState(null);
  const [giftReviewSheetOpen, setGiftReviewSheetOpen] = useState(false);
  const { data: pendingGiftReviews } = useLgGiftReviews({ status: 'pending', limit: 1 });
  const pendingGiftReviewCount = pendingGiftReviews?.total ?? 0;

  const attentionCount = (attention?.payment_issues?.length ?? 0)
    + (attention?.delivery_failed?.length ?? 0)
    + (attention?.rejected_redemptions?.length ?? 0)
    + (attention?.refund_locks?.length ?? 0)
    + (attention?.stuck_lg_payments?.length ?? 0);

  const openDetail = (id) => setSelectedId(id);
  const openGiftReviewDetail = (review) => { setSelectedGiftReview(review); setGiftReviewSheetOpen(true); };

  return (
    <>
      <PageHeader title="Localgifts" description="Gifts, purchases, redemptions and reviews" />

      <div className="space-y-4 p-6">
        {/* Critical Blocker #1 — financial overview panel. Same four pillars
            as Business dashboard so Admin can verify the figures always match. */}
        <FinancialOverviewPanel />

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="instances" className="cursor-pointer">Orders</TabsTrigger>
            <TabsTrigger value="templates" className="cursor-pointer">Gift Templates</TabsTrigger>
            <TabsTrigger value="attention" className="cursor-pointer">
              {attentionCount > 0 && <AlertTriangle size={13} className="text-destructive" />}
              Attention{attentionCount > 0 ? ` · ${attentionCount}` : ""}
            </TabsTrigger>
            <TabsTrigger value="deliveries" className="cursor-pointer" data-testid="tab-deliveries">
              {(deliveries?.summary?.overdue ?? 0) > 0 && <AlertTriangle size={13} className="text-destructive" />}
              Deliveries
            </TabsTrigger>
            <TabsTrigger value="reviews" className="cursor-pointer">Reviews</TabsTrigger>
            <TabsTrigger value="gift-reviews" className="cursor-pointer">
              Gift Reviews{pendingGiftReviewCount > 0 ? ` · ${pendingGiftReviewCount}` : ""}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="instances" className="mt-4">
            <InstancesTab onOpenDetail={openDetail} />
          </TabsContent>
          <TabsContent value="templates" className="mt-4">
            <TemplatesTab />
          </TabsContent>
          <TabsContent value="attention" className="mt-4">
            <AttentionTab onOpenDetail={openDetail} />
          </TabsContent>
          <TabsContent value="deliveries" className="mt-4">
            <DeliveriesTab onOpenDetail={openDetail} />
          </TabsContent>
          <TabsContent value="gift-reviews" className="mt-4">
            <GiftReviewsTab onOpenDetail={openGiftReviewDetail} />
          </TabsContent>
          <TabsContent value="reviews" className="mt-4">
            <ReviewsTab />
          </TabsContent>
        </Tabs>
      </div>

      <LgInstanceDetailSheet instanceId={selectedId || null} open={sheetOpen} onOpenChange={(v) => { if (!v) setSelectedId(""); }} />
      <GiftReviewDetailSheet review={selectedGiftReview} open={giftReviewSheetOpen} onOpenChange={setGiftReviewSheetOpen} />
    </>
  );
}
