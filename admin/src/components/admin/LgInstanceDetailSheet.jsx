"use client";

import { useState } from "react";
import { X, Copy, Check, Loader2 } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useLgInstance, useResendLgDelivery, useRefundLgGift, useNotifyLgSender } from "@/hooks/useLg";
import RefundLockPanel, { RefundAttemptsList } from "@/components/admin/RefundLockPanel";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { TimelinePanel, DeliveryAttemptsList, ScheduleHistoryList, DELIVERY_STATUS_LABEL, LogsPanel, formatDateTime, DeliveryOrdersPanel } from "@/components/admin/GiftJourneyPanels";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { formatDate } from "@/utils";
import { PaymentBadge, RedemptionBadge } from "@/components/admin/OrderStatusBadges";

const STATUS_STYLE = {
  active: "bg-success/10 text-success border-success/20",
  scheduled: "bg-muted text-muted-fg border-border",
  delivered: "bg-success/10 text-success border-success/20",
  delivery_failed: "bg-destructive/10 text-destructive border-destructive/20",
  partially_redeemed: "bg-gold/10 text-gold border-gold/30",
  redeemed: "bg-success/10 text-success border-success/20",
  expired: "bg-muted text-muted-fg border-border",
  refunded: "bg-destructive/10 text-destructive border-destructive/20",
  cancelled: "bg-destructive/10 text-destructive border-destructive/20",
};

const TERMINAL_STATUSES = ["redeemed", "expired", "refunded", "cancelled"];

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button onClick={copy} className="ml-1.5 cursor-pointer text-muted-fg hover:text-charcoal transition-colors" title="Copy">
      {copied ? <Check size={12} className="text-success" /> : <Copy size={12} />}
    </button>
  );
}

function Row({ label, value, copyable }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <span className="text-xs text-muted-fg">{label}</span>
      <span className="flex items-center text-xs text-right font-medium text-charcoal break-all">
        {value ?? "—"}
        {copyable && value && <CopyButton text={String(value)} />}
      </span>
    </div>
  );
}

function RedemptionRow({ r }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 border-b border-border last:border-0 text-xs">
      <div className="min-w-0">
        <span className={r.result === "success" ? "font-medium text-success" : "font-medium text-destructive"}>
          {r.result === "success" ? "Redeemed" : `Rejected — ${r.reject_reason ?? "unknown"}`}
        </span>
        {r.amount_cents != null && <p className="text-muted-fg">{euros(r.amount_cents)} · balance {euros(r.balance_before_cents)} → {euros(r.balance_after_cents)}</p>}
        {r.device && <p className="text-muted-fg">{r.device}</p>}
      </div>
      <span className="shrink-0 text-muted-fg">{formatDate(r.redeemed_at)}</span>
    </div>
  );
}

export default function LgInstanceDetailSheet({ instanceId, open, onOpenChange }) {
  const { data: instance, isLoading } = useLgInstance(instanceId);
  const resendDelivery = useResendLgDelivery();
  const notifySender = useNotifyLgSender();
  const refund = useRefundLgGift();
  const [actionError, setActionError] = useState("");
  const [confirmingRefund, setConfirmingRefund] = useState(false);
  const [refundAmountInput, setRefundAmountInput] = useState("");
  const isDesktop = useMediaQuery("(min-width: 640px)");

  // Direct user request — admin can correct a typo'd recipient email before
  // resending, not just resend to the same (possibly wrong) address. `null`
  // = not yet touched, so the field starts pre-filled with the real current
  // address rather than blank.
  const [recipientEmailDraft, setRecipientEmailDraft] = useState(null);
  const [senderNotified, setSenderNotified] = useState(false);

  const handleResend = async () => {
    setActionError("");
    const trimmed = recipientEmailDraft?.trim();
    const isCorrection = trimmed && trimmed !== instance?.recipient_email;
    try {
      await resendDelivery.mutateAsync({ id: instanceId, recipientEmail: isCorrection ? trimmed : undefined });
      setRecipientEmailDraft(null);
    } catch (err) {
      setActionError(err.data?.error ?? err.message ?? "Failed to resend delivery.");
    }
  };

  const handleNotifySender = async () => {
    setActionError("");
    try {
      await notifySender.mutateAsync(instanceId);
      setSenderNotified(true);
      setTimeout(() => setSenderNotified(false), 3000);
    } catch (err) {
      setActionError(err.data?.error ?? err.message ?? "Failed to notify the sender.");
    }
  };

  const remainingRefundableCents = instance
    ? instance.price_paid_cents - (instance.refunded_amount_cents ?? 0)
    : 0;

  const openRefundConfirm = () => {
    setActionError("");
    setRefundAmountInput((remainingRefundableCents / 100).toFixed(2));
    setConfirmingRefund(true);
  };

  const handleRefund = async () => {
    setActionError("");
    const euroValue = Number(refundAmountInput);
    if (!refundAmountInput || Number.isNaN(euroValue) || euroValue <= 0) {
      setActionError("Enter a valid refund amount.");
      return;
    }
    const amountCents = Math.round(euroValue * 100);
    const isFullRefund = amountCents === remainingRefundableCents;
    try {
      // Omit amountCents entirely for the full-amount case — matches the
      // backend's own "omit = full refund" default rather than relying on
      // an exact cents match to floating-point-derived math.
      await refund.mutateAsync({ id: instanceId, amountCents: isFullRefund ? undefined : amountCents });
      setConfirmingRefund(false);
    } catch (err) {
      setActionError(err.data?.error ?? err.message ?? "Failed to process refund.");
    }
  };

  const isTerminal = instance && TERMINAL_STATUSES.includes(instance.status);
  const refundLocked = !!instance?.refund_lock;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isDesktop ? "right" : "bottom"}
        className={isDesktop
          ? "w-full sm:max-w-xl flex flex-col overflow-hidden px-0 pt-0"
          : "flex flex-col overflow-hidden px-0 pt-0 max-h-[85dvh] rounded-t-xl"}
        showCloseButton={false}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-popover px-6 py-4">
          <SheetTitle>Gift instance detail</SheetTitle>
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
        ) : instance ? (
          <div className="mt-4 space-y-6">
            {/* Payment and redemption are separate axes (client review 2023-10-26) - shown side by side, each labelled. */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2" data-testid="order-status-axes">
              <div className="flex items-center gap-2 text-xs text-muted-fg">Payment <PaymentBadge status={instance.payment_status} /></div>
              <div className="flex items-center gap-2 text-xs text-muted-fg">Redemption <RedemptionBadge status={instance.redemption_status} /></div>
              {instance.delivery_status && (
                <div className="flex items-center gap-2 text-xs text-muted-fg">
                  Delivery
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${instance.status === "delivery_failed" ? STATUS_STYLE.delivery_failed : "bg-muted text-muted-fg border-border"}`}>
                    {DELIVERY_STATUS_LABEL[instance.delivery_status] ?? instance.delivery_status}
                  </span>
                </div>
              )}
            </div>

            {refundLocked && <RefundLockPanel instance={instance} />}

            <Tabs defaultValue="overview" className="gap-4">
              <TabsList variant="line" className="w-full justify-between gap-0" data-testid="journey-tabs">
                <TabsTrigger value="overview" className="px-1.5 text-xs sm:text-[13px]">Overview</TabsTrigger>
                <TabsTrigger value="timeline" className="px-1.5 text-xs sm:text-[13px]">Timeline</TabsTrigger>
                <TabsTrigger value="delivery" className="px-1.5 text-xs sm:text-[13px]">Delivery</TabsTrigger>
                <TabsTrigger value="redemptions" className="px-1.5 text-xs sm:text-[13px]">Redemptions</TabsTrigger>
                <TabsTrigger value="logs" className="px-1.5 text-xs sm:text-[13px]">Logs</TabsTrigger>
              </TabsList>

              <TabsContent value="overview" className="space-y-6">
            <div>
              <Row label="Gift" value={instance.gift?.title_en ?? instance.gift?.title_nl} />
              <Row label="Gift ID" value={instance.gift_id_public} copyable />
              <Row label="Location" value={instance.location?.name} />
              <Row label="Type" value={instance.type} />
              <Row label="Buyer" value={[instance.buyer_name, instance.buyer_email].filter(Boolean).join(" · ")} copyable />
              <Row label="Purchase option" value={instance.is_gift ? "Send as a Gift" : "Self Receive"} />
              {instance.is_gift && (
                <>
                  <Row label="Recipient" value={[instance.recipient_name, instance.recipient_email].filter(Boolean).join(" · ")} copyable />
                  <Row label="Delivery mode" value={instance.delivery_mode} />
                  <Row label="Scheduled at" value={instance.scheduled_at ? formatDate(instance.scheduled_at) : "—"} />
                </>
              )}
              <Row label="Delivered at" value={instance.delivered_at ? formatDate(instance.delivered_at) : "—"} />
              <Row label="Delivery attempts" value={instance.delivery_attempts} />
              {instance.delivery_last_error && <Row label="Last delivery error" value={instance.delivery_last_error} />}
              <Row label="Gift price (business revenue)" value={euros(instance.price_paid_cents)} />
              {/* UXUI pack §9/§11 — the platform's own service fee + optional
                  video fee, direct user request ("make sure... show the
                  additional details as needed as we have this service fee
                  and video fee"). Shown only when a checkout-intent fee
                  breakdown actually exists (older purchases made before
                  this pack have neither field — both null, not 0). Platform
                  revenue, never part of "Gift price" above or the business's
                  payout — see LgPayoutDetailDialog.jsx / lg.payout.service.js,
                  both keyed off price_paid_cents, untouched by this. */}
              {(instance.service_fee_cents != null || instance.video_fee_cents != null) && (
                <>
                  <Row label="Gift service" value={euros(instance.service_fee_cents)} />
                  {instance.video_fee_cents > 0 && <Row label="Gift service – video" value={euros(instance.video_fee_cents)} />}
                  {/* instance.payment.amount_cents is the real, stored
                      Mollie total — used directly rather than re-summing
                      the parts, so this can never drift from what was
                      actually charged. */}
                  <Row label="Total charged to buyer" value={euros(instance.payment?.amount_cents)} />
                </>
              )}
              {instance.type === "value" && (
                <>
                  <Row label="Original value" value={euros(instance.value_cents)} />
                  <Row label="Remaining balance" value={euros(instance.balance_cents)} />
                </>
              )}
              <Row label="Expires" value={instance.expires_at ? formatDate(instance.expires_at) : "—"} />
              {instance.refunded_at && <Row label="Refunded" value={`${euros(instance.refunded_amount_cents)} on ${formatDate(instance.refunded_at)}`} />}
              <Row label="Payment provider status" value={instance.payment?.status} />
              <Row label="Mollie payment" value={instance.payment?.mollie_payment_id} copyable />
              <Row label="Created" value={formatDate(instance.created_at)} />
            </div>


            {instance.refund_attempts?.length > 0 && (
              <div className="rounded-lg border border-border p-4" data-testid="refund-attempts">
                <p className="mb-2 text-sm font-medium text-charcoal">Refund attempts</p>
                <RefundAttemptsList attempts={instance.refund_attempts} />
              </div>
            )}

            {/* Review */}
            <div className="rounded-lg border border-border p-4">
              <p className="mb-2 text-sm font-medium text-charcoal">Review</p>
              {instance.review ? (
                instance.review.submitted_at ? (
                  <div className="space-y-1 text-xs text-muted-fg">
                    <p>Price–quality: {instance.review.price_quality_rating}/5 · Category: {instance.review.category_quality_rating}/5</p>
                    <p>Service: {instance.review.service_rating}/5 · Overall: {instance.review.overall_rating}/5</p>
                    {instance.review.would_recommend != null && <p>Would recommend: {instance.review.would_recommend ? "Yes" : "No"}</p>}
                  </div>
                ) : (
                  <p className="text-xs text-muted-fg">{instance.review.invite_sent_at ? `Invite sent ${formatDate(instance.review.invite_sent_at)} — not yet answered.` : "Invite queued: it goes out a day after the redemption."}</p>
                )
              ) : (
                <p className="text-xs text-muted-fg">No review invite yet (queued automatically on full redemption).</p>
              )}
            </div>


            {/* Actions */}
            {actionError && (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{actionError}</p>
            )}


                <div className="flex flex-col gap-2">
              {!isTerminal && (
                confirmingRefund && !refundLocked ? (
                  <div className="space-y-2 rounded-lg border border-border p-3">
                    <label className="block text-xs text-muted-fg">
                      Refund amount (max €{(remainingRefundableCents / 100).toFixed(2)})
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-muted-fg">€</span>
                      <input
                        type="number"
                        min="0.01"
                        max={(remainingRefundableCents / 100).toFixed(2)}
                        step="0.01"
                        value={refundAmountInput}
                        onChange={(e) => setRefundAmountInput(e.target.value)}
                        className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-charcoal"
                      />
                    </div>
                    <p className="text-[11px] text-muted-fg">
                      A full-amount refund voids the gift (no longer redeemable). A partial amount is a money-only refund — the gift stays exactly as redeemable as before. Either way the Gift cannot be redeemed while Mollie processes the refund.
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        variant="destructive"
                        className="cursor-pointer flex-1"
                        disabled={refund.isPending}
                        onClick={handleRefund}
                      >
                        {refund.isPending ? <Loader2 size={14} className="animate-spin" /> : "Confirm refund"}
                      </Button>
                      <Button variant="outline" className="cursor-pointer" onClick={() => setConfirmingRefund(false)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <Button variant="outline" className="cursor-pointer text-destructive hover:text-destructive" disabled={refundLocked} onClick={openRefundConfirm}>
                      Refund via Mollie
                    </Button>
                    {refundLocked && <p className="text-[11px] text-muted-fg">A refund is already open for this Gift. Resolve it above first.</p>}
                  </>
                )
              )}

                </div>
              </TabsContent>

              <TabsContent value="timeline" className="space-y-3">
                <p className="text-xs text-muted-fg">Every event in order, with the real timestamp. This is the same journey the sender, recipient and business see.</p>
                <TimelinePanel instance={{...instance}} />
                <DeliveryOrdersPanel orders={instance.delivery_orders} />
              </TabsContent>

              <TabsContent value="delivery" className="space-y-4" data-testid="tab-delivery">
                <div>
                  <Row label="Delivery mode" value={instance.is_gift ? instance.delivery_mode : "Not a gift (for myself)"} />
                  <Row label="Delivery status" value={instance.delivery_status ? (DELIVERY_STATUS_LABEL[instance.delivery_status] ?? instance.delivery_status) : "—"} />
                  <Row label="Recipient" value={[instance.recipient_name, instance.recipient_email].filter(Boolean).join(" · ")} copyable />
                  <Row label="Scheduled for" value={instance.scheduled_at ? formatDateTime(instance.scheduled_at) : "—"} />
                  {instance.scheduled_timezone && <Row label="Time zone" value={instance.scheduled_timezone} />}
                  {instance.schedule_cancelled_at && <Row label="Schedule cancelled" value={formatDateTime(instance.schedule_cancelled_at)} />}
                  <Row label="Delivered at" value={instance.delivered_at ? formatDateTime(instance.delivered_at) : "—"} />
                  <Row label="Opened at" value={instance.revealed_at ? formatDateTime(instance.revealed_at) : "Not opened yet"} />
                  <Row label="Send attempts" value={instance.delivery_attempts} />
                  {instance.delivery_last_error && <Row label="Last delivery error" value={instance.delivery_last_error} />}
                </div>
                <div className="rounded-lg border border-border p-4">
                  <p className="mb-2 text-sm font-medium text-charcoal">Send attempts</p>
                  <DeliveryAttemptsList attempts={instance.delivery_attempts_log} />
                </div>
                <div className="rounded-lg border border-border p-4">
                  <p className="mb-2 text-sm font-medium text-charcoal">Schedule changes</p>
                  <ScheduleHistoryList history={instance.schedule_history} />
                </div>
            {/* Actions */}
            {actionError && (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{actionError}</p>
            )}


                <div className="flex flex-col gap-2">
              {instance.status === "delivery_failed" && (
                <div className="space-y-2 rounded-lg border border-border p-3">
                  <label className="block text-xs text-muted-fg">
                    Recipient email — correct it here if it&apos;s wrong, or leave as-is to just resend
                  </label>
                  <Input
                    value={recipientEmailDraft ?? instance.recipient_email ?? ""}
                    onChange={(e) => setRecipientEmailDraft(e.target.value)}
                    className="text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      className="cursor-pointer flex-1"
                      disabled={resendDelivery.isPending}
                      onClick={handleResend}
                    >
                      {resendDelivery.isPending
                        ? <Loader2 size={14} className="animate-spin" />
                        : recipientEmailDraft?.trim() && recipientEmailDraft.trim() !== instance.recipient_email
                          ? "Correct & resend"
                          : "Resend delivery"}
                    </Button>
                    <Button
                      variant="outline"
                      className="cursor-pointer flex-1"
                      disabled={notifySender.isPending}
                      onClick={handleNotifySender}
                    >
                      {notifySender.isPending ? <Loader2 size={14} className="animate-spin" /> : "Notify sender"}
                    </Button>
                  </div>
                  {senderNotified && <p className="text-xs text-success">Sender notified — email sent to {instance.buyer_email}.</p>}
                  <p className="text-[11px] text-muted-fg">
                    &quot;Notify sender&quot; emails {instance.buyer_email ?? "the buyer"} to let them know delivery failed, in case they need to supply a corrected address.
                  </p>
                </div>
              )}


                </div>
              </TabsContent>

              <TabsContent value="redemptions" className="space-y-4" data-testid="tab-redemptions">
                {instance.type === "value" && (
                  <div>
                    <Row label="Original value" value={euros(instance.value_cents)} />
                    <Row label="Used so far" value={euros((instance.value_cents ?? 0) - (instance.balance_cents ?? 0))} />
                    <Row label="Remaining balance" value={euros(instance.balance_cents)} />
                  </div>
                )}
            {/* Redemption ledger */}
            <div className="rounded-lg border border-border p-4">
              <p className="mb-2 text-sm font-medium text-charcoal">Redemption history</p>
              {instance.redemptions?.length ? (
                <div>{instance.redemptions.map((r) => <RedemptionRow key={r.id} r={r} />)}</div>
              ) : (
                <p className="text-xs text-muted-fg">No redemption attempts yet.</p>
              )}
            </div>


              </TabsContent>

              <TabsContent value="logs" className="space-y-3" data-testid="tab-logs">
                <p className="text-xs text-muted-fg">Audit trail for this Gift: refunds, delivery corrections, redemptions and other actions.</p>
                <LogsPanel instance={instance} />
              </TabsContent>
            </Tabs>
          </div>
        ) : (
          <p className="mt-6 text-sm text-muted-fg">Gift instance not found.</p>
        )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
