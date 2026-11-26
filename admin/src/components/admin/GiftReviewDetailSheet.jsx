"use client";

/**
 * TASK 37 (Phase 8, part 4) — per-Gift review detail + Approve/Reject.
 * Modeled directly on DeletionRequestDetailSheet.jsx (this project's own
 * closest real precedent for a pending/approved/rejected queue + detail-
 * sheet pattern) and reuses the same "Gift real content" field set TASK 36's
 * business+first-Gift review view already established (title, category,
 * price/value, offer conditions), rather than inventing a new shape.
 */
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, CheckCircle2, ExternalLink, X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import GiftClassificationPanel from "@/components/admin/GiftClassificationPanel";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useApproveGiftReview, useRejectGiftReview } from "@/hooks/useLg";
import TranslationConfirm from "@/components/admin/TranslationConfirm";
import { formatDate } from "@/utils";
import { getAdminBasePath } from "@/lib/adminPortal";
import OfferReferenceValuePanel from "@/components/admin/OfferReferenceValuePanel";
import GiftTranslationsPanel from "@/components/admin/GiftTranslationsPanel";
import { approveErrorMessage, offerReferenceState } from "@/lib/voucherTheme";

const STATUS_STYLE = {
  pending:  "bg-yellow-50 text-yellow-700 border-yellow-200",
  approved: "bg-green-50  text-green-700  border-green-200",
  rejected: "bg-red-50    text-red-600    border-red-200",
};

const STATUS_LABEL = {
  pending:  "Pending review",
  approved: "Approved & published",
  // A "rejected" Gift review is not final: the Gift stays a draft, the business sees
  // "Changes requested" with the reason, edits it and submits again (a fresh review row).
  rejected: "Changes requested",
};

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");

function Row({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <span className="shrink-0 text-xs text-muted-fg">{label}</span>
      <span className="text-xs text-right font-medium text-charcoal wrap-break-word">{value ?? "—"}</span>
    </div>
  );
}

export default function GiftReviewDetailSheet({ review, open, onOpenChange }) {
  const isDesktop = useMediaQuery("(min-width: 640px)");
  const approve = useApproveGiftReview();
  const reject  = useRejectGiftReview();

  const pathname = usePathname();
  const [approveConfirmOpen, setApproveConfirmOpen] = useState(false);
  const [translationsOk, setTranslationsOk] = useState(false); // A5
  // Outcome of the action just taken, keyed to the review so it never leaks onto another one.
  const [outcome, setOutcome] = useState(null);
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState("");
  const [actionError, setActionError] = useState("");

  // `review` is a snapshot from the list, so a verification made in this sheet is overlaid here until the list refetches.
  const [referenceOverride, setReferenceOverride] = useState(null);
  const gift = review?.gift
    ? { ...review.gift, id: review.gift.id ?? review.gift_id, ...(referenceOverride?.reviewId === review.id ? referenceOverride.fields : {}) }
    : undefined;
  const offerBlock = gift?.type === "offer" ? offerReferenceState(gift) : null;
  const blockedByReference = !!offerBlock && !offerBlock.ok;
  const done = outcome && outcome.id === review?.id ? outcome.kind : null;
  const businessLive = review?.partner?.onboarding_status === "live";
  const fullGiftHref = review?.gift_id ? `${getAdminBasePath(pathname)}/give/gifts/${review.gift_id}` : null;

  const handleApprove = async () => {
    if (!review) return;
    setActionError("");
    try {
      await approve.mutateAsync({ id: review.id, translationsConfirmed: translationsOk });
      setApproveConfirmOpen(false);
      setOutcome({ id: review.id, kind: "approved" });
    } catch (err) {
      setApproveConfirmOpen(false);
      setActionError(approveErrorMessage(err, "Failed to approve this Gift."));
    }
  };

  const openRejectConfirm = () => { setActionError(""); setRejectNote(""); setRejectConfirmOpen(true); };
  const handleReject = async () => {
    if (!review) return;
    try {
      await reject.mutateAsync({ id: review.id, note: rejectNote });
      setRejectConfirmOpen(false);
      setOutcome({ id: review.id, kind: "changes" });
    } catch (err) {
      setActionError(err.message ?? "Failed to request changes for this Gift.");
    }
  };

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
            <SheetTitle>Gift Review</SheetTitle>
            <button
              onClick={() => onOpenChange(false)}
              className="rounded-md p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 pb-8">
            {review ? (
              <div className="mt-4 space-y-6">
                <span className={`inline-flex w-fit items-center rounded-full border px-2.5 py-1 text-xs font-medium capitalize ${STATUS_STYLE[review.status] ?? "bg-muted text-muted-fg border-border"}`}>
                  {STATUS_LABEL[review.status] ?? review.status}
                </span>

                {/* Pre-launch 50-point check #8 fix — this row now carries
                    a real reason when the checklist's own two escalation
                    conditions apply: the business's verification has gone
                    stale (12+ months since it was last confirmed), or a
                    material profile-change request is currently pending
                    for this business. Deliberately NOT a second review
                    workflow — same row, same Approve/Reject actions below
                    — this banner just tells the admin to also look at the
                    BUSINESS, not only the Gift, before deciding. */}
                {review.escalation_reason && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <p>
                      {review.escalation_reason === "verification_expired"
                        ? "This business's verification is stale (12+ months since it was last confirmed) — re-verify them, not just this Gift, before deciding."
                        : "A material business-info change is currently pending for this business — review that too before deciding on this Gift."}
                    </p>
                  </div>
                )}

                {review.status === "pending" && !businessLive && !done && (
                  <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <p>This business is not LIVE yet, so its Gift cannot be published. Activate the business first (Business reviews).</p>
                  </div>
                )}

                {fullGiftHref && (
                  <Link href={fullGiftHref} className="inline-flex items-center gap-1.5 text-xs font-medium text-charcoal underline-offset-2 hover:underline">
                    Open full Gift <ExternalLink size={12} aria-hidden="true" />
                  </Link>
                )}

                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Business</p>
                  <Row label="Business" value={review.partner?.name} />
                  <Row label="Location" value={review.location?.name} />
                </div>

                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Gift</p>
                  <Row label="Title (EN)" value={gift?.title_en} />
                  <Row label="Title (NL)" value={gift?.title_nl} />
                  <Row label="Type" value={gift?.type} />
                  <Row label="Category" value={gift?.category} />
                  <Row label="Price" value={euros(gift?.price_cents)} />
                  {gift?.type === "value" && <Row label="Value" value={euros(gift?.value_cents)} />}
                  {gift?.type === "offer" && <Row label="Show value on voucher (buyer only)" value={gift?.show_value_on_voucher ? "Yes" : "No"} />}
                  <Row label="Current status" value={gift?.status} />
                </div>

                <GiftTranslationsPanel
                  key={`tr-${review.gift_id}`}
                  gift={gift}
                  editable={review.status === "pending" && !done}
                  onSaved={(fields) => setReferenceOverride((o) => ({ reviewId: review.id, fields: { ...(o?.reviewId === review.id ? o.fields : {}), ...fields } }))}
                />

                {gift?.type === "offer" && (
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">t.w.v. verification (Admin)</p>
                    <OfferReferenceValuePanel
                      key={review.gift_id}
                      gift={gift}
                      editable={review.status === "pending" && !done}
                      onChanged={(fields) => setReferenceOverride((o) => ({ reviewId: review.id, fields: { ...(o?.reviewId === review.id ? o.fields : {}), ...fields } }))}
                    />
                  </div>
                )}

                {review?.gift_id && (
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Classification (Admin)</p>
                    <GiftClassificationPanel key={review.gift_id} giftId={review.gift_id} compact />
                  </div>
                )}

                {(gift?.offer_conditions_en || gift?.offer_conditions_nl) && (
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Offer conditions</p>
                    {gift?.offer_conditions_en && (
                      <p className="rounded-lg border border-border bg-surface-muted p-3 text-xs text-charcoal leading-relaxed whitespace-pre-wrap mb-2">
                        {gift.offer_conditions_en}
                      </p>
                    )}
                    {gift?.offer_conditions_nl && (
                      <p className="rounded-lg border border-border bg-surface-muted p-3 text-xs text-charcoal leading-relaxed whitespace-pre-wrap">
                        {gift.offer_conditions_nl}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Request</p>
                  <Row label="Requested at" value={formatDate(review.requested_at)} />
                  <Row label="Resolved at"  value={review.resolved_at ? formatDate(review.resolved_at) : null} />
                </div>

                {review.note && (
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Note (shown to business)</p>
                    <p className="rounded-lg border border-border bg-surface-muted p-4 text-sm text-charcoal leading-relaxed whitespace-pre-wrap">
                      {review.note}
                    </p>
                  </div>
                )}

                {actionError && <p className="text-sm text-destructive">{actionError}</p>}

                {done && (
                  <div data-testid="gift-review-outcome" className="space-y-3 rounded-lg border border-success/30 bg-success/5 p-4 text-sm">
                    <p className="flex items-center gap-2 font-medium text-success">
                      <CheckCircle2 size={16} aria-hidden="true" />
                      {done === "approved" ? "Gift approved and published" : "Changes requested"}
                    </p>
                    <p className="text-xs text-muted-fg">
                      {done === "approved"
                        ? "The Gift is now live and can be bought. This is recorded in the audit log."
                        : "The Gift stays a draft. The business sees your reason, can edit the Gift and submit it again."}
                    </p>
                    <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => onOpenChange(false)}>Back to Gift reviews</Button>
                  </div>
                )}

                {review.status === "pending" && !done && (
                  <div className="space-y-2 pt-2">
                    <p className="text-xs text-muted-fg">Next step: approve to publish this Gift, or request changes with a reason for the business.</p>
                    {blockedByReference && <p className="text-xs font-medium text-destructive" data-testid="approve-blocked-reason">{offerBlock.reason}</p>}
                    <div className="flex items-center gap-2">
                      <Button
                        className="flex-1 cursor-pointer"
                        onClick={() => { setActionError(""); setApproveConfirmOpen(true); }}
                        disabled={approve.isPending || !businessLive || blockedByReference}
                      >
                        Approve &amp; publish
                      </Button>
                      <Button
                        variant="outline"
                        className="flex-1 cursor-pointer"
                        onClick={openRejectConfirm}
                        disabled={reject.isPending}
                      >
                        Request changes
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-6 text-sm text-muted-fg">No review selected.</p>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Approve confirmation (client review 2023-10-26: every important action needs a confirmation) */}
      <Dialog open={approveConfirmOpen} onOpenChange={(v) => { if (!approve.isPending) setApproveConfirmOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Approve and publish this Gift?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">
            The Gift goes live immediately and customers can buy it. The completeness check runs again first.
          </p>
          <TranslationConfirm checked={translationsOk} onChange={setTranslationsOk} hint="Use Edit under Translations to add or correct the NL / EN text." />
          {actionError && <p className="text-sm text-destructive">{actionError}</p>}
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="outline" size="sm" onClick={() => setApproveConfirmOpen(false)} disabled={approve.isPending} className="cursor-pointer">Cancel</Button>
            <Button size="sm" onClick={handleApprove} disabled={approve.isPending || !translationsOk} className="cursor-pointer" data-testid="gift-review-approve-confirm">
              {approve.isPending ? "Publishing…" : "Approve & publish"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Request changes — reason REQUIRED */}
      <Dialog
        open={rejectConfirmOpen}
        onOpenChange={(v) => { if (!reject.isPending) setRejectConfirmOpen(v); }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Request changes to this Gift?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">
            The Gift stays a draft. The business sees this reason and can edit and resubmit it.
          </p>
          <Textarea
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder="Reason for the business — what needs to change? (required)"
            rows={3}
          />
          {actionError && <p className="text-sm text-destructive">{actionError}</p>}
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="outline" size="sm" onClick={() => setRejectConfirmOpen(false)} disabled={reject.isPending} className="cursor-pointer">
              Cancel
            </Button>
            <Button size="sm" onClick={handleReject} disabled={reject.isPending || !rejectNote.trim()} className="cursor-pointer">
              {reject.isPending ? "Sending…" : "Request changes"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
