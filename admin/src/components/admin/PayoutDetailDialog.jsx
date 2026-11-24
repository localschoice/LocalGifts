"use client";

import { useState } from "react";
import { Loader2, Copy, Check } from "lucide-react";
import {
  usePayoutDetail,
  useVerifyPayoutDetails,
  useCreatePayoutBatch,
  useMarkBatchPaid,
  useCancelBatch,
} from "@/hooks/usePayouts";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency, formatDate } from "@/utils";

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
const BATCH_STATUS_STYLES = {
  pending: "border-warning/30 bg-warning/10 text-warning",
  paid: "border-success/30 bg-success/10 text-success",
  cancelled: "border-border bg-surface-muted text-muted-fg",
};

// Direct product request (2026-09-23): "I should be able to copy name,
// bank name and account number" — same real navigator.clipboard pattern
// already established in LgInstanceDetailSheet.jsx's own CopyButton.
function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button type="button" onClick={copy} className="ml-1.5 cursor-pointer text-muted-fg hover:text-charcoal transition-colors" title="Copy">
      {copied ? <Check size={12} className="text-success" /> : <Copy size={12} />}
    </button>
  );
}

function Section({ title, sub, children }) {
  return (
    <div className="rounded-lg border border-border">
      <div className="border-b border-border p-4">
        <h3 className="text-sm font-semibold text-charcoal">{title}</h3>
        {sub && <p className="text-xs text-muted-fg">{sub}</p>}
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

export default function PayoutDetailDialog({ partnerId, open, onOpenChange }) {
  const { data, isLoading } = usePayoutDetail(partnerId);
  const verify = useVerifyPayoutDetails();
  const createBatch = useCreatePayoutBatch();
  const markPaid = useMarkBatchPaid();
  const cancelBatch = useCancelBatch();

  const [actionError, setActionError] = useState("");
  const [createConfirmOpen, setCreateConfirmOpen] = useState(false);
  const [markPaidTarget, setMarkPaidTarget] = useState(null); // batch row
  const [reference, setReference] = useState("");
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [cancelTarget, setCancelTarget] = useState(null); // batch row

  const details = data?.payout_details;
  const verificationStatus = details?.verification_status ?? "missing";
  const figures = data?.figures;

  const handleVerify = async () => {
    setActionError("");
    try {
      await verify.mutateAsync(partnerId);
    } catch (err) {
      setActionError(err.message ?? "Failed to verify payout details.");
    }
  };

  const handleCreateBatch = async () => {
    setActionError("");
    try {
      await createBatch.mutateAsync(partnerId);
      setCreateConfirmOpen(false);
    } catch (err) {
      setActionError(err.message ?? "Failed to create payout batch.");
    }
  };

  const openMarkPaid = (batch) => {
    setActionError("");
    setReference("");
    setPaidAt(new Date().toISOString().slice(0, 10));
    setMarkPaidTarget(batch);
  };

  const handleMarkPaid = async () => {
    setActionError("");
    try {
      await markPaid.mutateAsync({ batchId: markPaidTarget.id, partnerId, reference, paid_at: paidAt });
      setMarkPaidTarget(null);
    } catch (err) {
      setActionError(err.message ?? "Failed to mark batch as paid.");
    }
  };

  const handleCancelBatch = async () => {
    setActionError("");
    try {
      await cancelBatch.mutateAsync({ batchId: cancelTarget.id, partnerId });
      setCancelTarget(null);
    } catch (err) {
      setActionError(err.message ?? "Failed to cancel batch.");
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
          <div className="shrink-0 border-b border-border px-6 py-4">
            <DialogTitle>{data?.partner?.name ?? "Vendor payout detail"}</DialogTitle>
            {data?.partner?.email && <p className="text-xs text-muted-fg">{data.partner.email}</p>}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {isLoading || !partnerId ? (
              <div className="flex items-center justify-center p-16">
                <Loader2 className="animate-spin text-muted-fg" size={24} />
              </div>
            ) : (
              <>
                <Section title="Bank details">
                  {details ? (
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 text-sm">
                          <p className="flex items-center text-charcoal">
                            <span className="font-medium">{details.account_holder_name}</span>
                            <CopyButton text={details.account_holder_name} />
                          </p>
                          <p className="flex items-center text-muted-fg">
                            {details.iban}
                            <CopyButton text={details.iban} />
                          </p>
                          <p className="flex items-center text-muted-fg">
                            {details.bank_name}
                            <CopyButton text={details.bank_name} />
                          </p>
                        </div>
                        <span className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-xs font-medium ${VERIFICATION_STYLES[verificationStatus]}`}>
                          {VERIFICATION_LABELS[verificationStatus]}
                        </span>
                      </div>
                      {verificationStatus !== "verified" && (
                        <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={handleVerify} disabled={verify.isPending}>
                          {verify.isPending ? <><Loader2 size={13} className="animate-spin" /> Verifying…</> : "Mark as verified"}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-fg">This vendor hasn&apos;t submitted payout details yet.</p>
                  )}
                </Section>

                <Section title="Payable now" sub="Completed, non-refunded orders not yet included in a payout batch">
                  {figures ? (
                    <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                      <div>
                        <p className="text-xs text-muted-fg">Gross</p>
                        <p className="font-medium text-charcoal">{formatCurrency(figures.gross_cents)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-fg">Processing fee</p>
                        <p className="font-medium text-charcoal">− {formatCurrency(figures.processing_fee_cents)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-fg">Commission</p>
                        <p className="font-medium text-charcoal">− {formatCurrency(figures.commission_cents)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-fg">Payable</p>
                        <p className="font-semibold text-success">{formatCurrency(figures.payable_cents)}</p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-fg">Nothing payable right now.</p>
                  )}

                  {data?.clawbacks?.length > 0 && (
                    <ul className="mt-3 space-y-1.5 border-t border-border pt-3">
                      {data.clawbacks.map((c) => (
                        <li key={c.id} className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-muted-fg">{c.reason}</span>
                          <span className="shrink-0 font-medium text-destructive">− {formatCurrency(c.amount_cents)}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-4 flex justify-end">
                    <Button
                      size="sm"
                      className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
                      onClick={() => setCreateConfirmOpen(true)}
                      disabled={verificationStatus !== "verified" || !figures || figures.payable_cents <= 0}
                    >
                      Create payout batch
                    </Button>
                  </div>
                </Section>

                <Section title="Payout history">
                  {!data?.batches?.length ? (
                    <p className="text-sm text-muted-fg">No batches yet.</p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {data.batches.map((b) => (
                        <li key={b.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-charcoal">{formatCurrency(b.payable_cents)}</p>
                            <p className="text-xs text-muted-fg">
                              {formatDate(b.period_from)} – {formatDate(b.period_to)}
                              {b.reference ? ` · ${b.reference}` : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${BATCH_STATUS_STYLES[b.status]}`}>
                              {b.status}
                            </span>
                            {b.status === "pending" && (
                              <>
                                <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => openMarkPaid(b)}>
                                  Mark paid
                                </Button>
                                <Button size="sm" variant="outline" className="cursor-pointer border-destructive/40 text-destructive hover:bg-destructive/10" onClick={() => setCancelTarget(b)}>
                                  Cancel
                                </Button>
                              </>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                {actionError && <p className="text-sm text-destructive">{actionError}</p>}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Create batch confirm */}
      <Dialog open={createConfirmOpen} onOpenChange={(v) => { if (!createBatch.isPending) setCreateConfirmOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Create payout batch?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">
            This locks {figures ? formatCurrency(figures.payable_cents) : "the current payable amount"} for{" "}
            {data?.partner?.name} into a new batch. Pay the vendor manually via bank transfer, then mark the batch as
            paid.
          </p>
          {actionError && <p className="text-sm text-destructive">{actionError}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setCreateConfirmOpen(false)} disabled={createBatch.isPending}>
              Cancel
            </Button>
            <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={handleCreateBatch} disabled={createBatch.isPending}>
              {createBatch.isPending ? <><Loader2 size={13} className="animate-spin" /> Creating…</> : "Create batch"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Mark paid */}
      <Dialog open={!!markPaidTarget} onOpenChange={(v) => { if (!markPaid.isPending) setMarkPaidTarget(v ? markPaidTarget : null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Mark batch as paid</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-fg">
              Amount: <span className="font-medium text-charcoal">{markPaidTarget ? formatCurrency(markPaidTarget.payable_cents) : ""}</span>
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="payout-reference">Bank transfer reference</Label>
              <Input id="payout-reference" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. bank transaction ID" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payout-paid-at">Paid on</Label>
              <Input id="payout-paid-at" type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
            </div>
            {actionError && <p className="text-sm text-destructive">{actionError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setMarkPaidTarget(null)} disabled={markPaid.isPending}>
                Cancel
              </Button>
              <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={handleMarkPaid} disabled={markPaid.isPending || !reference.trim()}>
                {markPaid.isPending ? <><Loader2 size={13} className="animate-spin" /> Saving…</> : "Mark as paid"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Cancel batch confirm */}
      <Dialog open={!!cancelTarget} onOpenChange={(v) => { if (!cancelBatch.isPending) setCancelTarget(v ? cancelTarget : null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Cancel this batch?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">
            Its orders will become payable again and can be included in a future batch. Only possible while a batch is
            still pending — this doesn&apos;t reverse any money movement.
          </p>
          {actionError && <p className="text-sm text-destructive">{actionError}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setCancelTarget(null)} disabled={cancelBatch.isPending}>
              Back
            </Button>
            <Button size="sm" variant="destructive" className="cursor-pointer" onClick={handleCancelBatch} disabled={cancelBatch.isPending}>
              {cancelBatch.isPending ? <><Loader2 size={13} className="animate-spin" /> Cancelling…</> : "Cancel batch"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
