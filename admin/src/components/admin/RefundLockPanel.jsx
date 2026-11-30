"use client";

/**
 * Voucher Strategy 1.0, spec section 7: a refund locks the Gift BEFORE Mollie is called, so a lock here means the Gift cannot be redeemed.
 *   pending: Mollie has it, or we have not heard back. Reconcile asks Mollie for the real state.
 *   failed:  money did not move. The Gift stays locked until an Admin retries or explicitly releases it (it never reactivates by itself).
 * Release is offered for a failed refund only: the server refuses a pending one, and "Check with Mollie" turns a pending refund that never reached Mollie into a failed one.
 */
import { useState } from "react";
import { AlertTriangle, Clock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useReconcileLgRefund, useReleaseLgRefund, useRetryLgRefund } from "@/hooks/useLg";
import { formatDateTime } from "@/components/admin/GiftJourneyPanels";

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");

const ATTEMPT_LABEL = { pending: "Pending", failed: "Failed", completed: "Completed", released: "Released" };
const ATTEMPT_STYLE = {
  pending: "text-gold",
  failed: "text-destructive",
  completed: "text-success",
  released: "text-muted-fg",
};

export function RefundAttemptsList({ attempts }) {
  return (
    <div>
      {attempts.map((a) => (
        <div key={a.id} className="flex items-start justify-between gap-4 border-b border-border py-2 text-xs last:border-0">
          <div className="min-w-0">
            <p className={`font-medium ${ATTEMPT_STYLE[a.status] ?? "text-charcoal"}`}>{ATTEMPT_LABEL[a.status] ?? a.status} · {euros(a.amount_cents)}</p>
            {/* Client answers 7/8 (30 Nov 2026): what of the fees went back, and what LocalGifts kept. Kept fees are LocalGifts' money. */}
            {(a.service_fee_cents > 0 || a.video_fee_cents > 0 || a.payment_fee_cents > 0) && (
              <p className="text-muted-fg">Fees refunded: {euros((a.service_fee_cents ?? 0) + (a.video_fee_cents ?? 0) + (a.payment_fee_cents ?? 0))}</p>
            )}
            {a.retained_service_fee_cents > 0 && <p className="text-muted-fg">Retained Gift service fee: {euros(a.retained_service_fee_cents)}</p>}
            {a.retained_video_fee_cents > 0 && <p className="text-muted-fg">Retained Gift service fee – video: {euros(a.retained_video_fee_cents)}</p>}
            {a.reason && <p className="text-muted-fg">Reason: {a.reason}</p>}
            {a.error_message && <p className="break-words text-destructive">{a.error_message}</p>}
            {a.resolution_reason && <p className="text-muted-fg">Resolution: {a.resolution_reason}</p>}
            {a.mollie_refund_id && <p className="break-all font-mono text-muted-fg">{a.mollie_refund_id}</p>}
            {a.actor_type && <p className="text-muted-fg">By {a.actor_type}</p>}
          </div>
          <span className="shrink-0 text-right text-muted-fg">
            {formatDateTime(a.created_at)}
            {a.resolved_at && <><br />Resolved {formatDateTime(a.resolved_at)}</>}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function RefundLockPanel({ instance }) {
  const retry = useRetryLgRefund();
  const reconcile = useReconcileLgRefund();
  const release = useReleaseLgRefund();
  const [retryOpen, setRetryOpen] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [releaseReason, setReleaseReason] = useState("");
  const [error, setError] = useState("");

  const failed = instance.refund_lock === "failed";
  const open = instance.refund_attempts?.find((a) => a.status === "pending" || a.status === "failed");
  const canRelease = failed;
  const busy = retry.isPending || reconcile.isPending || release.isPending;
  const message = (err, fallback) => err.data?.message ?? err.data?.error ?? err.message ?? fallback;

  const handleReconcile = async () => {
    setError("");
    try { await reconcile.mutateAsync({ id: instance.id }); } catch (err) { setError(message(err, "Could not check this refund with Mollie.")); }
  };
  const handleRetry = async () => {
    setError("");
    try { await retry.mutateAsync({ id: instance.id }); setRetryOpen(false); } catch (err) { setRetryOpen(false); setError(message(err, "The refund retry failed.")); }
  };
  const handleRelease = async () => {
    setError("");
    try {
      await release.mutateAsync({ id: instance.id, reason: releaseReason.trim() });
      setReleaseOpen(false);
      setReleaseReason("");
    } catch (err) {
      setReleaseOpen(false);
      setError(message(err, "Could not release this lock."));
    }
  };

  return (
    <div className={`space-y-2 rounded-lg border p-3 ${failed ? "border-destructive/30 bg-destructive/5" : "border-gold/30 bg-gold/10"}`} data-testid="refund-lock-panel" data-lock={instance.refund_lock}>
      <p className={`flex items-center gap-1.5 text-sm font-medium ${failed ? "text-destructive" : "text-charcoal"}`}>
        {failed ? <AlertTriangle className="size-4 shrink-0" aria-hidden="true" /> : <Clock className="size-4 shrink-0" aria-hidden="true" />}
        {failed ? "Refund failed: Gift locked" : "Refund pending: Gift locked"}
      </p>
      <p className="text-xs text-muted-fg">
        {failed
          ? "No money was returned. The Gift stays locked and cannot be redeemed until you retry the refund or release the lock."
          : "The Gift cannot be redeemed while this refund is open. It updates when Mollie confirms; Check with Mollie asks now."}
        {instance.refund_locked_at ? ` Locked since ${formatDateTime(instance.refund_locked_at)}.` : ""}
      </p>
      {open?.error_message && <p className="break-words text-xs text-destructive">{open.error_message}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {failed && (
          <Button type="button" size="sm" className="cursor-pointer" disabled={busy} onClick={() => { setError(""); setRetryOpen(true); }}>Retry refund</Button>
        )}
        <Button type="button" size="sm" variant="outline" className="cursor-pointer" disabled={busy} onClick={handleReconcile}>
          {reconcile.isPending ? <Loader2 size={14} className="animate-spin" /> : "Check with Mollie"}
        </Button>
        {canRelease && (
          <Button type="button" size="sm" variant="outline" className="cursor-pointer text-destructive hover:text-destructive" disabled={busy} onClick={() => { setError(""); setReleaseReason(""); setReleaseOpen(true); }}>Release lock</Button>
        )}
      </div>

      <Dialog open={retryOpen} onOpenChange={(v) => { if (!retry.isPending) setRetryOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Retry this refund?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">This sends the refund{open ? ` of ${euros(open.amount_cents)}` : ""} to Mollie again. If the last attempt failed on a timeout, check the Mollie dashboard first so the buyer is not refunded twice.</p>
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" size="sm" className="cursor-pointer" disabled={retry.isPending} onClick={() => setRetryOpen(false)}>Cancel</Button>
            <Button size="sm" className="cursor-pointer" disabled={retry.isPending} onClick={handleRetry}>{retry.isPending ? "Sending…" : "Retry refund"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={releaseOpen} onOpenChange={(v) => { if (!release.isPending) setReleaseOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Release this refund lock?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">
            This <strong className="text-charcoal">reactivates the Gift for redemption</strong>: its QR and code work again and no refund is made. Only do this once you have confirmed in Mollie that no money was returned. The reason is saved in the audit log.
          </p>
          <Textarea value={releaseReason} onChange={(e) => setReleaseReason(e.target.value)} placeholder="Reason for releasing the lock (required)" rows={3} aria-label="Reason for releasing the lock" />
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" size="sm" className="cursor-pointer" disabled={release.isPending} onClick={() => setReleaseOpen(false)}>Cancel</Button>
            <Button variant="destructive" size="sm" className="cursor-pointer" disabled={release.isPending || !releaseReason.trim()} onClick={handleRelease}>{release.isPending ? "Releasing…" : "Release and reactivate"}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
