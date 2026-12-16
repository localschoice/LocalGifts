"use client";

/**
 * Onboarding Admin (Track 04, TASK 4) — the real Review Detail template,
 * replacing TASK 3's placeholder at this same route. The "DECIDE" half of
 * the root contract's Queue/Detail split (board page 3/6): "Business + first
 * Gift for initial onboarding, show submitted snapshot beside current
 * review evidence, display verification/location/payout readiness and Gift
 * rules, return only actions valid for the current server state."
 *
 * Covers `IN_REVIEW -> {CHANGES_REQUIRED, REJECTED, APPROVED_AWAITING_
 * PAYMENT}` (board page 4/6, top 3 rows) directly, PLUS (TASK 5) the
 * `PAID_AWAITING_ACTIVATION -> LIVE` row via `PaidAwaitingActivationPanel`
 * — replacing this file's own TASK 4 placeholder branch in
 * `ReadOnlyStatusNotice` below.
 *
 * Reuses `usePartners.js`'s 4 existing mutation hooks AS-IS (per this
 * task's own explicit instruction) — the real, working, revision-aware
 * (TASK 1 wired `resolveOpenReview` into all three) Approve/Request
 * Changes/Reject/verification actions. Nothing about their server-side
 * behavior is reimplemented here, only a new UI on top that also shows the
 * revision/snapshot context `PartnerDetailModal.jsx`'s older
 * `OnboardingReviewSection` never had.
 */
import GiftClassificationPanel from "@/components/admin/GiftClassificationPanel";
import OfferReferenceValuePanel from "@/components/admin/OfferReferenceValuePanel";
import { CARD_SLOGAN_MAX } from "@/components/admin/LocationCardSlogan";
import { approveErrorMessage, offerReferenceState } from "@/lib/voucherTheme";
import TranslationConfirm from "@/components/admin/TranslationConfirm";
import { useState } from "react";
import { useParams, usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2, Clock, ExternalLink, Loader2, Pencil, XCircle } from "lucide-react";
import { useOnboardingReviewDetail } from "@/hooks/useOnboardingReviews";
import {
  useUpdatePartnerVerification,
  useApprovePartnerOnboarding,
  useRequestPartnerChanges,
  useRejectPartnerOnboarding,
  useReopenPartnerOnboarding,
  useCancelPartnerSubscription,
} from "@/hooks/usePartners";
import { useUpdateLocation } from "@/hooks/useLocations";
import { giveBusinessService } from "@/services/giveBusinessService";
import { useUpdateGiveGiftBaseFields } from "@/hooks/useGiveGift";
import { useVerifyLgPayoutDetails, useRejectLgPayoutDetails, useAdminEditLgPayoutDetails } from "@/hooks/usePayouts";
import { keys } from "@/lib/query/keys";
import PageHeader from "@/components/admin/PageHeader";
import { PaidAwaitingActivationPanel } from "@/components/admin/PaidAwaitingActivationPanel";
import { PartnerOfferPicker, OfferAmount, offerLabel } from "@/components/admin/PartnerOfferPicker";
import { PartnerOfferPanel } from "@/components/admin/PartnerOfferPanel";
import GiveAuditDetailSheet from "@/components/admin/GiveAuditDetailSheet";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ONBOARDING_STATUS_STYLE, ONBOARDING_STATUS_LABEL } from "@/lib/onboardingStatus";
import { getAdminBasePath } from "@/lib/adminPortal";
import { formatDateTime, formatDateOnly } from "@/utils";

// Real, direct user-found gap: a self-registered business's address is
// free-text (AddressMapPickerMap.jsx lets the merchant type without ever
// confirming a real map pin), and nothing in this whole onboarding pipeline
// required real coordinates before submission — yet Confirm Go Live's own
// Guard 7 (`hasFiniteCoordinates`) DOES require them, with material-field
// locking (assertFieldsNotLocked, business.onboarding.service.js) blocking
// the business's OWN profile page from fixing `coordinates` once
// `approved_awaiting_payment`+ — a real, confirmed dead end reported live
// ("why it let me complete the first business page if its not valid i
// can't access that page now"). Reuses the EXACT same real search+map
// re-geocode component Give Admin's own Business Detail page already built
// for this identical problem (track 02, TASK 2) — not a second picker.
const GiveReGeocodePicker = dynamic(() => import("@/components/admin/GiveReGeocodePicker"), {
  ssr: false, // Leaflet touches `window` at import time
  loading: () => <div className="h-56 animate-pulse rounded-md border border-border bg-surface-muted" />,
});

function hasFiniteCoordinates(coordinates) {
  return Number.isFinite(coordinates?.lat) && Number.isFinite(coordinates?.lng);
}

const REVIEW_STATUS_STYLE = {
  in_review:        "bg-yellow-50 text-yellow-700 border-yellow-200",
  changes_required: "bg-orange-50 text-orange-700 border-orange-200",
  rejected:         "bg-red-50 text-red-600 border-red-200",
  approved:         "bg-green-50 text-green-700 border-green-200",
};

function Row({ label, value, changed }) {
  return (
    <div className="flex items-start justify-between gap-4 text-xs">
      <span className="shrink-0 text-muted-fg">{label}</span>
      <span className={`text-right font-medium wrap-break-word ${changed ? "text-amber-600" : "text-charcoal"}`}>
        {value || <span className="opacity-40">—</span>}
        {changed && <span className="ml-1 text-[10px] font-normal text-amber-600">(changed)</span>}
      </span>
    </div>
  );
}

function Section({ title, children, action }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-fg">{title}</p>
        {action}
      </div>
      <div className="space-y-1.5 rounded-lg border border-border bg-surface p-4">{children}</div>
    </div>
  );
}

// Pre-launch 50-point check #5 fix — real gap found: nothing anywhere in
// admin let a reviewer directly correct/complete a business's submitted
// info (name/address/category/phone/website/descriptions, or the Gift's
// price/value/validity/etc.) — this whole page was read-only display, so
// the ONLY tool a reviewer had for a wrong field was "Request changes" and
// send it back to the business. Reuses the existing generic admin editors
// (`PUT /api/admin/locations/:id` via useUpdateLocation, `PATCH
// /api/admin/give/gifts/:id` via useUpdateGiveGiftBaseFields — the SAME
// endpoints the Locations directory / Give Admin Gift Detail pages already
// use) rather than building a third implementation.
//
// Critical Blocker #3 ("Admin must have full manual control over ALL
// Business data") widened this from `isInReview`-only to every status —
// admin edits never go through `assertFieldsNotLocked` (that lock only ever
// governs the BUSINESS's own edit endpoints, business.lg.service.js), so
// there was never a real reason to restrict admin's own inline quick-edit
// to `in_review`. A full field inventory (categories, hours, images, logo,
// menu) is intentionally NOT duplicated inline here — "Open full editor"
// links out to the real, existing full-featured editors
// (`/admin/locations/:id`, `/admin/give/gifts/:id`) instead, so every field
// a business can touch stays a single implementation, not a third copy.
function EditableField({ label, value, onChange, multiline }) {
  return (
    <div className="space-y-1">
      <label className="text-[10px] font-medium uppercase tracking-wider text-muted-fg">{label}</label>
      {multiline ? (
        <Textarea value={value ?? ""} onChange={(e) => onChange(e.target.value)} rows={2} className="text-xs" />
      ) : (
        <Input value={value ?? ""} onChange={(e) => onChange(e.target.value)} className="h-8 text-xs" />
      )}
    </div>
  );
}

// Critical Blocker #2 ("Bank/payout details are missing from Business
// Onboarding") — real, direct project-owner request: admin should see the
// payout details ABOVE the Confirm Go Live area and be able to either
// accept them or ask for changes right there, for whichever of the two
// real post-approval statuses (`approved_awaiting_payment`, before payment;
// `paid_awaiting_activation`, after) the business is currently in — payout
// is asked for AFTER Business+Gift are already approved, per the client's
// own confirmed required order. "Request changes" is deliberately scoped
// to ONLY `partner_payout_details.verification_status`/`admin_note` — it
// does NOT touch `partners.onboarding_status` (no whole-application
// `changes_required` detour needed): `onboardingRoute.js`'s own gate
// already forces the business straight back onto the real payout-details
// page the moment `verification_status === 'rejected'`, showing this exact
// note (`PayoutDetailsForm.jsx`).
function PayoutDetailsSection({ partnerId, payoutDetails }) {
  const verifyPayout = useVerifyLgPayoutDetails();
  const rejectPayout = useRejectLgPayoutDetails();
  const adminEditPayout = useAdminEditLgPayoutDetails();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState("");
  const [actionError, setActionError] = useState("");

  // Critical Blocker #3 ("Admin must have full manual control over ALL
  // Business data") — direct product request: bank details were previously
  // verify/reject-only from the admin side (the business is the only party
  // who could ever type the actual values in). Admin can now enter/correct
  // them directly — writes the same `partner_payout_details` row
  // verify/reject already act on, no second copy — and it's saved already
  // verified (an admin typing it in IS the verification), same trust level
  // as clicking "Approve payout details" on a business submission.
  const [editingPayout, setEditingPayout] = useState(false);
  const [payoutForm, setPayoutForm] = useState(null);
  const [payoutSaveError, setPayoutSaveError] = useState("");

  const startEditPayout = () => {
    setPayoutSaveError("");
    setPayoutForm({
      account_holder_name: payoutDetails?.account_holder_name ?? "",
      iban: payoutDetails?.iban ?? "",
      bank_name: payoutDetails?.bank_name ?? "",
    });
    setEditingPayout(true);
  };
  const cancelEditPayout = () => { setEditingPayout(false); setPayoutForm(null); setPayoutSaveError(""); };
  const savePayout = async () => {
    setPayoutSaveError("");
    try {
      await adminEditPayout.mutateAsync({ partnerId, data: payoutForm });
      setEditingPayout(false);
      setPayoutForm(null);
    } catch (err) {
      setPayoutSaveError(err.message ?? "Could not save payout details.");
    }
  };

  const handleVerify = async () => {
    setActionError("");
    try {
      await verifyPayout.mutateAsync(partnerId);
    } catch (err) {
      setActionError(err.message ?? "Could not verify payout details.");
    }
  };

  const openReject = () => { setActionError(""); setRejectNote(""); setRejectOpen(true); };
  const handleReject = async () => {
    setActionError("");
    try {
      await rejectPayout.mutateAsync({ partnerId, note: rejectNote });
      setRejectOpen(false);
    } catch (err) {
      setActionError(err.message ?? "Could not request changes to payout details.");
    }
  };

  return (
    <div className="rounded-lg border border-border bg-surface p-4 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-fg">Payout details</p>
          {!editingPayout && (
            <button onClick={startEditPayout} className="flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer">
              <Pencil size={11} aria-hidden="true" /> {payoutDetails ? "Edit" : "Enter manually"}
            </button>
          )}
        </div>
        {!editingPayout && payoutDetails && (
          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${
            payoutDetails.verification_status === "verified"
              ? "bg-green-50 text-green-700 border-green-200"
              : payoutDetails.verification_status === "rejected"
                ? "bg-red-50 text-red-600 border-red-200"
                : "bg-yellow-50 text-yellow-700 border-yellow-200"
          }`}>
            {payoutDetails.verification_status === "verified"
              ? "Verified"
              : payoutDetails.verification_status === "rejected"
                ? "Changes requested"
                : "Pending verification"}
          </span>
        )}
      </div>

      {editingPayout ? (
        <>
          <EditableField label="Account holder name" value={payoutForm.account_holder_name} onChange={(v) => setPayoutForm((f) => ({ ...f, account_holder_name: v }))} />
          <EditableField label="IBAN" value={payoutForm.iban} onChange={(v) => setPayoutForm((f) => ({ ...f, iban: v }))} />
          <EditableField label="Bank name" value={payoutForm.bank_name} onChange={(v) => setPayoutForm((f) => ({ ...f, bank_name: v }))} />
          <p className="text-[10px] text-muted-fg">Saving here marks the details as verified immediately — you&apos;re entering them directly, not approving a business submission.</p>
          {payoutSaveError && <p className="text-xs text-destructive">{payoutSaveError}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button onClick={cancelEditPayout} disabled={adminEditPayout.isPending} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
              Cancel
            </button>
            <button onClick={savePayout} disabled={adminEditPayout.isPending} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer">
              {adminEditPayout.isPending ? "Saving…" : "Save & verify"}
            </button>
          </div>
        </>
      ) : payoutDetails ? (
        <>
          <Row label="Account holder" value={payoutDetails.account_holder_name} />
          <Row label="IBAN" value={payoutDetails.iban} />
          <Row label="Bank name" value={payoutDetails.bank_name} />
          {payoutDetails.verification_status === "rejected" && payoutDetails.admin_note && (
            <div className="mt-1 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
              <XCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <p>&ldquo;{payoutDetails.admin_note}&rdquo;</p>
            </div>
          )}
          {actionError && <p className="text-xs text-destructive">{actionError}</p>}
          {payoutDetails.verification_status !== "verified" && (
            <div className="flex gap-2 pt-2">
              <button
                onClick={handleVerify}
                disabled={verifyPayout.isPending || rejectPayout.isPending}
                className="flex items-center gap-1.5 rounded-lg bg-success px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer transition-opacity"
              >
                {verifyPayout.isPending ? (
                  <>
                    <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                    Verifying…
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    Approve payout details
                  </>
                )}
              </button>
              <button
                onClick={openReject}
                disabled={verifyPayout.isPending || rejectPayout.isPending}
                className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer transition-colors"
              >
                <XCircle className="size-3.5" aria-hidden="true" />
                Request changes
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="text-xs text-muted-fg">No payout details submitted yet by business.</p>
      )}

      <Dialog open={rejectOpen} onOpenChange={(v) => { if (!rejectPayout.isPending) setRejectOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Request changes to payout details?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">
            The business will see this note on their payout-details page and must fix it before they can proceed.
          </p>
          <Textarea
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder="e.g. The account holder name doesn't match your business name."
            rows={3}
            className="text-sm"
          />
          <div className="flex justify-end gap-2 mt-2">
            <button onClick={() => setRejectOpen(false)} disabled={rejectPayout.isPending} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
              Cancel
            </button>
            <button onClick={handleReject} disabled={rejectPayout.isPending || !rejectNote.trim()} className="rounded-lg bg-destructive px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer">
              {rejectPayout.isPending ? "Sending…" : "Send"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const LG_PLAN_LABEL = { day_one: "Day One (€99/yr)", regular: "Regular" };

// Critical Blocker #3 ("Admin must have full manual control over ALL
// Business data") — "Subscription/plan information" was previously
// admin-read-only everywhere (admin.subscriptions.controller.js's own doc
// comment used to say so explicitly). The only real admin-side action that
// makes sense without risking a duplicate Mollie subscription is Cancel
// (reusing the business's own real cancelSubscription logic) — an admin
// wanting a business on a different plan cancels here, then the business
// (or their own "Choose a plan" flow) starts a fresh one, rather than this
// page inventing a second start-subscription path.
function SubscriptionSection({ partnerId, subscription }) {
  const cancelSubscription = useCancelPartnerSubscription(partnerId);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [actionError, setActionError] = useState("");

  const handleCancel = async () => {
    setActionError("");
    try {
      await cancelSubscription.mutateAsync();
      setConfirmOpen(false);
    } catch (err) {
      setActionError(err.message ?? "Could not cancel subscription.");
    }
  };

  return (
    <Section title="Subscription">
      {subscription ? (
        <>
          <Row label="Plan" value={LG_PLAN_LABEL[subscription.plan_type] ?? subscription.plan_type} />
          <Row label="Status" value={subscription.status} />
          <Row label="Price" value={subscription.price_cents != null ? `€${(subscription.price_cents / 100).toFixed(2)}/yr` : null} />
          <Row label="Current period ends" value={formatDateTime(subscription.current_period_end)} />
          {subscription.cancel_at_period_end && (
            <p className="pt-1 text-[10px] text-muted-fg">Cancelled — access continues until the current period ends.</p>
          )}
          {actionError && <p className="text-xs text-destructive">{actionError}</p>}
          {subscription.status === "active" && !subscription.cancel_at_period_end && (
            <div className="flex justify-end pt-2">
              <button
                onClick={() => { setActionError(""); setConfirmOpen(true); }}
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/20 cursor-pointer transition-colors"
              >
                Cancel subscription
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="text-xs text-muted-fg">No subscription found.</p>
      )}

      <Dialog open={confirmOpen} onOpenChange={(v) => { if (!cancelSubscription.isPending) setConfirmOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Cancel this business&apos;s subscription?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">
            Stops future billing immediately (real Mollie cancel). Access stays in place until the current period ends.
          </p>
          {actionError && <p className="text-sm text-destructive">{actionError}</p>}
          <div className="flex justify-end gap-2 mt-2">
            <button onClick={() => setConfirmOpen(false)} disabled={cancelSubscription.isPending} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
              Keep it
            </button>
            <button onClick={handleCancel} disabled={cancelSubscription.isPending} className="rounded-lg bg-destructive px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer">
              {cancelSubscription.isPending ? "Cancelling…" : "Cancel subscription"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </Section>
  );
}

// ─── Read-only states for every non-in_review, non-paid_awaiting_activation
// status (board's own "return only actions valid for the current server
// state" rule). `paid_awaiting_activation` is NOT handled here as of TASK 5
// — it has a real action now (Confirm Go Live), rendered directly by the
// main component below via `PaidAwaitingActivationPanel`, since that panel
// needs the full detail payload (subscription/invoice data) and mutation
// hooks, not just `partner` the way every other read-only branch here does. ──
function ReadOnlyStatusNotice({ partner }) {
  const status = partner.onboarding_status;

  if (status === "approved_awaiting_payment") {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-700">
        <Clock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <p>Approved — awaiting payment. Nothing to do until the business selects a plan and pays.</p>
      </div>
    );
  }
  if (status === "rejected") {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
        <XCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <p>
          Rejected{partner.changes_requested_note ? `: ${partner.changes_requested_note}` : "."} The business cannot resubmit on
          their own — reopen below if they&apos;ve convinced you otherwise.
        </p>
      </div>
    );
  }
  if (status === "live") {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 p-3 text-xs text-success">
        <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <p>Live. This business completed onboarding.</p>
      </div>
    );
  }
  if (status === "changes_required") {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-orange-200 bg-orange-50 p-3 text-xs text-orange-700">
        <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <p>Changes requested — waiting for the business to resubmit. No action available until they do.</p>
      </div>
    );
  }
  return null;
}

export default function OnboardingReviewDetailPage() {
  const { partnerId } = useParams();
  // Same portal-aware fix as the queue list — stay inside /lg-admin's own
  // chrome when "Back to queue" or "Open full editor" is clicked from there.
  const pathname = usePathname();
  const adminBase = getAdminBasePath(pathname);
  const queueHref = `${adminBase}/onboarding`;
  const { data, isLoading, error } = useOnboardingReviewDetail(partnerId);
  const qc = useQueryClient();

  const updateVerification = useUpdatePartnerVerification(partnerId);
  const approve = useApprovePartnerOnboarding(partnerId);
  const requestChanges = useRequestPartnerChanges(partnerId);
  const reject = useRejectPartnerOnboarding(partnerId);
  const reopen = useReopenPartnerOnboarding(partnerId);
  const updateLocation = useUpdateLocation();
  const updateGift = useUpdateGiveGiftBaseFields(data?.gift?.id);

  const [fixingCoordinates, setFixingCoordinates] = useState(false);
  const [coordinatesError, setCoordinatesError] = useState("");
  const [savingCoordinates, setSavingCoordinates] = useState(false);
  const handleCommitCoordinates = async (coords, addressLabel) => {
    setCoordinatesError("");
    setSavingCoordinates(true);
    try {
      // 14 Dec 2026: the same endpoint as Give > Business, so the address text, postcode and city follow the corrected point.
      await giveBusinessService.updateCoordinates(data.location.id, { ...coords, address_label: addressLabel });
      await qc.invalidateQueries({ queryKey: keys.locations.all() });
      // Same real fix saveBusiness already needed: useUpdateLocation's own
      // onSuccess only invalidates the generic locations list/detail keys,
      // not THIS page's own onboarding-review-detail query — without this,
      // the DB write succeeds but the UI keeps showing the stale (missing)
      // coordinates until a manual refresh.
      await qc.invalidateQueries({ queryKey: keys.onboardingReviews.detail(partnerId) });
      setFixingCoordinates(false);
    } catch (err) {
      setCoordinatesError(err.message ?? "Could not save the corrected location.");
    } finally {
      setSavingCoordinates(false);
    }
  };

  const [editingBusiness, setEditingBusiness] = useState(false);
  const [businessForm, setBusinessForm] = useState(null);
  const [businessSaveError, setBusinessSaveError] = useState("");
  const [editingGift, setEditingGift] = useState(false);
  const [giftForm, setGiftForm] = useState(null);
  const [giftSaveError, setGiftSaveError] = useState("");

  const [noteDraft, setNoteDraft] = useState(null); // null = not yet touched, falls back to server value below
  // Track 03+04, TASK 7 — real gap found and closed: the contract JSON
  // marks APPROVE `confirmationRequired: true`, same as REJECT (which
  // already had a dialog) and CONFIRM_GO_LIVE (also already had one) —
  // Approve was the one action of the three that skipped it, a single
  // click immediately called the mutation. Board screen 04 ("Beslissing"/
  // "Approve business?") shows this exact confirmation in the mock too.
  const [approveConfirmOpen, setApproveConfirmOpen] = useState(false);
  // Selected Partners: Standard preselected, never an automatic discount.
  const [offerMonths, setOfferMonths] = useState(0);
  const [offerReason, setOfferReason] = useState("");
  const [translationsOk, setTranslationsOk] = useState(false); // A5
  const [changesConfirmOpen, setChangesConfirmOpen] = useState(false);
  const [changesNote, setChangesNote] = useState("");
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState("");
  const [reopenConfirmOpen, setReopenConfirmOpen] = useState(false);
  const [actionError, setActionError] = useState("");
  // Track 03+04, TASK 7 — audit-UI fix (see admin.onboardingReviews.
  // service.js's own doc comment on ONBOARDING_AUDIT_ACTIONS for the full
  // finding). Reuses GiveAuditDetailSheet.jsx as-is, same component track
  // 02's own TASK 6 built for this exact purpose.
  const [selectedAuditEvent, setSelectedAuditEvent] = useState(null);

  if (isLoading) {
    return (
      <>
        <PageHeader title="Review detail" />
        <div className="space-y-4 p-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg bg-surface-muted" />
          ))}
        </div>
      </>
    );
  }

  if (error || !data) {
    return (
      <>
        <PageHeader title="Review detail" />
        <p className="p-6 text-sm text-muted-fg">Partner not found.</p>
      </>
    );
  }

  const { partner, location, gift, reviews, latest_review: latestReview, changed_since_submission: changes, audit_history: auditHistory } = data;
  const isInReview = partner.onboarding_status === "in_review";
  // Voucher Strategy 1.0: an Offer cannot be approved without a verified t.w.v. A Value Gift has none, so it is unaffected.
  const offerBlock = gift?.type === "offer" ? offerReferenceState(gift) : null;
  const blockedByReference = !!offerBlock && !offerBlock.ok;
  const canApprove = isInReview && (partner.phone_verified || partner.in_person_verified) && !blockedByReference;
  const note = noteDraft ?? partner.verification_note ?? "";
  const isSavingPhone = updateVerification.isPending && "phone_verified" in (updateVerification.variables ?? {});
  const isSavingInPerson = updateVerification.isPending && "in_person_verified" in (updateVerification.variables ?? {});

  const locationChanged = (field) => changes?.location?.includes(field);
  const giftChanged = (field) => changes?.gift?.includes(field);

  const openApproveConfirm = () => { setActionError(""); setApproveConfirmOpen(true); };
  const handleApprove = async () => {
    setActionError("");
    try {
      await approve.mutateAsync({ translationsConfirmed: translationsOk, offer: { freeMonths: offerMonths, reason: offerReason } });
      setApproveConfirmOpen(false);
    } catch (err) {
      setActionError(approveErrorMessage(err, "Could not approve."));
    }
  };

  const openChangesConfirm = () => { setActionError(""); setChangesNote(""); setChangesConfirmOpen(true); };
  const handleRequestChanges = async () => {
    setActionError("");
    try {
      await requestChanges.mutateAsync(changesNote);
      setChangesConfirmOpen(false);
    } catch (err) {
      setActionError(err.message ?? "Could not request changes.");
    }
  };

  const openRejectConfirm = () => { setActionError(""); setRejectNote(""); setRejectConfirmOpen(true); };
  const handleReject = async () => {
    setActionError("");
    try {
      await reject.mutateAsync(rejectNote);
      setRejectConfirmOpen(false);
    } catch (err) {
      setActionError(err.message ?? "Could not reject.");
    }
  };

  const startEditBusiness = () => {
    setBusinessSaveError("");
    setBusinessForm({
      name: location?.name ?? "",
      kvk_number: location?.kvk_number ?? "",
      category: location?.category ?? "",
      address: location?.address ?? "",
      phone: location?.contact?.phone ?? "",
      website: location?.website ?? "",
      description_nl: location?.description_nl ?? "",
      description_en: location?.description_en ?? "",
      card_slogan_nl: location?.card_slogan_nl ?? "",
      card_slogan_en: location?.card_slogan_en ?? "",
    });
    setEditingBusiness(true);
  };
  const cancelEditBusiness = () => { setEditingBusiness(false); setBusinessForm(null); setBusinessSaveError(""); };
  const saveBusiness = async () => {
    setBusinessSaveError("");
    try {
      const { phone, card_slogan_nl: sloganNl, card_slogan_en: sloganEn, ...rest } = businessForm;
      await updateLocation.mutateAsync({ id: location.id, data: { ...rest, card_slogan_nl: sloganNl.trim() || null, card_slogan_en: sloganEn.trim() || null, contact: { ...(location.contact ?? {}), phone } } });
      await qc.invalidateQueries({ queryKey: keys.onboardingReviews.detail(partnerId) });
      setEditingBusiness(false);
      setBusinessForm(null);
    } catch (err) {
      setBusinessSaveError(err.message ?? "Could not save.");
    }
  };

  const startEditGift = () => {
    setGiftSaveError("");
    setGiftForm({
      title_nl: gift?.title_nl ?? "",
      title_en: gift?.title_en ?? "",
      price_cents: gift?.price_cents != null ? String(gift.price_cents / 100) : "",
      value_cents: gift?.value_cents != null ? String(gift.value_cents / 100) : "",
      validity_days: gift?.validity_days != null ? String(gift.validity_days) : "",
      offer_conditions_nl: gift?.offer_conditions_nl ?? "",
      offer_conditions_en: gift?.offer_conditions_en ?? "",
    });
    setEditingGift(true);
  };
  const cancelEditGift = () => { setEditingGift(false); setGiftForm(null); setGiftSaveError(""); };
  const saveGift = async () => {
    setGiftSaveError("");
    const price = Number(giftForm.price_cents);
    if (!giftForm.price_cents || !Number.isFinite(price) || price <= 0) {
      setGiftSaveError("Price must be a number greater than 0.");
      return;
    }
    if (gift.type === "value") {
      const value = Number(giftForm.value_cents);
      if (!giftForm.value_cents || !Number.isFinite(value) || value <= 0) {
        setGiftSaveError("Value must be a number greater than 0.");
        return;
      }
    }
    try {
      const payload = {
        title_nl: giftForm.title_nl,
        title_en: giftForm.title_en,
        price_cents: Math.round(price * 100),
        offer_conditions_nl: giftForm.offer_conditions_nl,
        offer_conditions_en: giftForm.offer_conditions_en,
      };
      if (gift.type === "value") payload.value_cents = Math.round(Number(giftForm.value_cents) * 100);
      if (giftForm.validity_days) payload.validity_days = Number(giftForm.validity_days);
      await updateGift.mutateAsync(payload);
      await qc.invalidateQueries({ queryKey: keys.onboardingReviews.detail(partnerId) });
      setEditingGift(false);
      setGiftForm(null);
    } catch (err) {
      setGiftSaveError(err.message ?? "Could not save.");
    }
  };

  const openReopenConfirm = () => { setActionError(""); setReopenConfirmOpen(true); };
  const handleReopen = async () => {
    setActionError("");
    try {
      await reopen.mutateAsync();
      setReopenConfirmOpen(false);
    } catch (err) {
      setActionError(err.message ?? "Could not reopen.");
    }
  };

  return (
    <>
      <PageHeader
        title={partner.name}
        description={partner.email}
        actions={
          <Link href={queueHref} className="flex items-center gap-1.5 text-sm text-muted-fg hover:text-charcoal">
            <ArrowLeft size={14} /> Back to queue
          </Link>
        }
      />

      <div className="max-w-4xl space-y-6 p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${ONBOARDING_STATUS_STYLE[partner.onboarding_status] ?? "bg-muted text-muted-fg border-border"}`}>
              {ONBOARDING_STATUS_LABEL[partner.onboarding_status] ?? partner.onboarding_status}
            </span>
            {/* Direct project-owner request (2026-09-18) — a small pill
                right next to the status badge itself (same shape/size,
                green instead of red), not a separate full-width action
                block below. Rendered here (not inside ReadOnlyStatusNotice)
                since it needs the real mutation hook + its own
                confirmation dialog, not just `partner` to read. */}
            {partner.onboarding_status === "rejected" && (
              <button
                onClick={openReopenConfirm}
                disabled={reopen.isPending}
                className="inline-flex items-center rounded-full border border-success/30 bg-success/10 px-2.5 py-0.5 text-xs font-medium text-success hover:bg-success/20 disabled:opacity-50 cursor-pointer transition-colors"
              >
                {reopen.isPending ? "Reopening…" : "Reopen for review"}
              </button>
            )}
          </div>
          {latestReview && (
            <span className="text-xs text-muted-fg">
              Revision {latestReview.revision} · submitted {formatDateTime(latestReview.submitted_at)}
            </span>
          )}
        </div>

        <ReadOnlyStatusNotice partner={partner} />

        {/* Selected Partners (15 Dec 2026): the offer assigned at approval, its emails, and a reissue before payment. */}
        {["approved_awaiting_payment", "paid_awaiting_activation", "live"].includes(partner.onboarding_status) && (
          <PartnerOfferPanel partnerId={partnerId} onboardingStatus={partner.onboarding_status} />
        )}

        {/* Critical Blocker #2 — payout becomes REQUIRED after Business+Gift
            are approved (the client's own confirmed required order), and is
            rendered ABOVE the Confirm Go Live panel per direct project-owner
            request ("admin should see the payout details above the Go Live
            prompting them to accept it or ask for changes"). Critical
            Blocker #3 ("Admin must have full manual control over ALL
            Business data") widened this to render at every status, not just
            the two post-approval ones — an admin should be able to enter or
            correct bank details on a business's behalf at any time, same as
            every other business field on this page. */}
        <PayoutDetailsSection partnerId={partnerId} payoutDetails={data.payout_details} />

        {/* TASK 5 — the real action for this status, needs the full detail
            payload (subscription/invoice) + mutation hooks, so it's rendered
            directly here rather than inside ReadOnlyStatusNotice (see that
            function's own doc comment). */}
        {partner.onboarding_status === "paid_awaiting_activation" && (
          <PaidAwaitingActivationPanel partnerId={partnerId} data={data} />
        )}

        {changes?.hasChanges && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700">
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <p>Some fields have changed since this revision was submitted — flagged below. Verify the current data still matches what you&apos;re deciding on.</p>
          </div>
        )}

        <Section
          title="Business details"
          action={
            !editingBusiness ? (
              <div className="flex items-center gap-3">
                {/* Direct user request — this is always a LocalGifts business
                    (the onboarding flow doesn't exist for LocalChoice), so
                    "Open full editor" must land on the real LG detail view
                    (`?product=lg`), not the LocalChoice-shaped one
                    `/admin/locations` shows by default. */}
                {location?.id && (
                  <Link href={`${adminBase}/locations/${location.id}?product=lg`} className="flex items-center gap-1 text-xs font-medium text-muted-fg hover:text-charcoal">
                    <ExternalLink size={11} aria-hidden="true" /> Open full editor
                  </Link>
                )}
                <button onClick={startEditBusiness} className="flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer">
                  <Pencil size={11} aria-hidden="true" /> Edit
                </button>
              </div>
            ) : null
          }
        >
          {editingBusiness ? (
            <>
              <EditableField label="Name" value={businessForm.name} onChange={(v) => setBusinessForm((f) => ({ ...f, name: v }))} />
              <EditableField label="KVK number" value={businessForm.kvk_number} onChange={(v) => setBusinessForm((f) => ({ ...f, kvk_number: v }))} />
              <EditableField label="Category" value={businessForm.category} onChange={(v) => setBusinessForm((f) => ({ ...f, category: v }))} />
              <EditableField label="Address" value={businessForm.address} onChange={(v) => setBusinessForm((f) => ({ ...f, address: v }))} />
              <EditableField label="Phone" value={businessForm.phone} onChange={(v) => setBusinessForm((f) => ({ ...f, phone: v }))} />
              <EditableField label="Website" value={businessForm.website} onChange={(v) => setBusinessForm((f) => ({ ...f, website: v }))} />
              <EditableField label="Description (EN)" value={businessForm.description_en} onChange={(v) => setBusinessForm((f) => ({ ...f, description_en: v }))} multiline />
              <EditableField label="Description (NL)" value={businessForm.description_nl} onChange={(v) => setBusinessForm((f) => ({ ...f, description_nl: v }))} multiline />
              {/* Optional and Admin-only: left empty, the card has no slogan. */}
              <EditableField label="Gift card slogan (NL, optional)" value={businessForm.card_slogan_nl} onChange={(v) => setBusinessForm((f) => ({ ...f, card_slogan_nl: v.slice(0, CARD_SLOGAN_MAX) }))} />
              <EditableField label="Gift card slogan (EN, optional)" value={businessForm.card_slogan_en} onChange={(v) => setBusinessForm((f) => ({ ...f, card_slogan_en: v.slice(0, CARD_SLOGAN_MAX) }))} />
              {businessSaveError && <p className="text-xs text-destructive">{businessSaveError}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <button onClick={cancelEditBusiness} disabled={updateLocation.isPending} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
                  Cancel
                </button>
                <button onClick={saveBusiness} disabled={updateLocation.isPending} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer">
                  {updateLocation.isPending ? "Saving…" : "Save"}
                </button>
              </div>
            </>
          ) : (
            <>
              <Row label="Name" value={location?.name} changed={locationChanged("name")} />
              <Row label="KVK number" value={location?.kvk_number} changed={locationChanged("kvk_number")} />
              <Row label="Category" value={location?.category} changed={locationChanged("category")} />
              <Row label="Address" value={location?.address} changed={locationChanged("address")} />
              <Row label="Phone" value={location?.contact?.phone} />
              <Row label="Email" value={location?.contact?.email} />
              <Row label="Website" value={location?.website} />
              <Row label="Gift card slogan (NL)" value={location?.card_slogan_nl} />
              <Row label="Gift card slogan (EN)" value={location?.card_slogan_en} />
              <div className="pt-1">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-fg mb-1">Description (EN)</p>
                <p className="text-xs text-charcoal whitespace-pre-wrap">{location?.description_en || <span className="opacity-40">—</span>}</p>
              </div>
              <div className="pt-1">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-fg mb-1">Description (NL)</p>
                <p className="text-xs text-charcoal whitespace-pre-wrap">{location?.description_nl || <span className="opacity-40">—</span>}</p>
              </div>
            </>
          )}
        </Section>

        {partner.onboarding_status !== "live" && (
          <Section
            title="Location coordinates"
            action={
              !fixingCoordinates ? (
                <button onClick={() => setFixingCoordinates(true)} className="flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer">
                  <Pencil size={11} aria-hidden="true" /> {hasFiniteCoordinates(location?.coordinates) ? "Correct" : "Fix"}
                </button>
              ) : null
            }
          >
            {fixingCoordinates ? (
              <>
                <GiveReGeocodePicker
                  initialAddress={location?.address}
                  currentCoordinates={hasFiniteCoordinates(location?.coordinates) ? location.coordinates : null}
                  onCommit={handleCommitCoordinates}
                  committing={savingCoordinates}
                />
                {coordinatesError && <p className="mt-2 text-xs text-destructive">{coordinatesError}</p>}
                <div className="flex justify-end pt-2">
                  <button onClick={() => { setFixingCoordinates(false); setCoordinatesError(""); }} disabled={updateLocation.isPending} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
                    Cancel
                  </button>
                </div>
              </>
            ) : hasFiniteCoordinates(location?.coordinates) ? (
              <div className="flex items-center gap-2 text-xs text-success">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Valid coordinates ({location.coordinates.lat.toFixed(5)}, {location.coordinates.lng.toFixed(5)})
              </div>
            ) : (
              <div className="flex items-start gap-2 text-xs text-destructive">
                <XCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <p>No valid coordinates — Confirm Go Live requires this (Guard 7). The business&apos;s own address field is locked once approved, so this can only be fixed from here.</p>
              </div>
            )}
          </Section>
        )}

        <Section
          title="First Gift"
          action={
            gift && !editingGift ? (
              <div className="flex items-center gap-3">
                <Link href={`${adminBase}/give/gifts/${gift.id}`} className="flex items-center gap-1 text-xs font-medium text-muted-fg hover:text-charcoal">
                  <ExternalLink size={11} aria-hidden="true" /> Open full editor
                </Link>
                <button onClick={startEditGift} className="flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer">
                  <Pencil size={11} aria-hidden="true" /> Edit
                </button>
              </div>
            ) : null
          }
        >
          {gift ? (
            editingGift ? (
              <>
                <EditableField label="Title (EN)" value={giftForm.title_en} onChange={(v) => setGiftForm((f) => ({ ...f, title_en: v }))} />
                <EditableField label="Title (NL)" value={giftForm.title_nl} onChange={(v) => setGiftForm((f) => ({ ...f, title_nl: v }))} />
                <EditableField label="Price (€)" value={giftForm.price_cents} onChange={(v) => setGiftForm((f) => ({ ...f, price_cents: v }))} />
                {gift.type === "value" && (
                  <EditableField label="Value (€)" value={giftForm.value_cents} onChange={(v) => setGiftForm((f) => ({ ...f, value_cents: v }))} />
                )}
                <EditableField label="Validity (days)" value={giftForm.validity_days} onChange={(v) => setGiftForm((f) => ({ ...f, validity_days: v }))} />
                <EditableField label="Offer conditions (EN)" value={giftForm.offer_conditions_en} onChange={(v) => setGiftForm((f) => ({ ...f, offer_conditions_en: v }))} multiline />
                <EditableField label="Offer conditions (NL)" value={giftForm.offer_conditions_nl} onChange={(v) => setGiftForm((f) => ({ ...f, offer_conditions_nl: v }))} multiline />
                {giftSaveError && <p className="text-xs text-destructive">{giftSaveError}</p>}
                <div className="flex justify-end gap-2 pt-1">
                  <button onClick={cancelEditGift} disabled={updateGift.isPending} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
                    Cancel
                  </button>
                  <button onClick={saveGift} disabled={updateGift.isPending} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer">
                    {updateGift.isPending ? "Saving…" : "Save"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <Row label="Title (EN)" value={gift.title_en} />
                <Row label="Title (NL)" value={gift.title_nl} />
                <Row label="Type" value={gift.type} />
                <Row label="Price" value={gift.price_cents != null ? `€${(gift.price_cents / 100).toFixed(2)}` : null} changed={giftChanged("price_cents")} />
                {gift.type === "value" && (
                  <Row label="Value" value={gift.value_cents != null ? `€${(gift.value_cents / 100).toFixed(2)}` : null} changed={giftChanged("value_cents")} />
                )}
                {gift.type === "offer" && <Row label="Show value on voucher (buyer only)" value={gift.show_value_on_voucher ? "Yes" : "No"} />}
                <Row label="Validity (days)" value={gift.validity_days} changed={giftChanged("validity_days")} />
                <Row label="End date" value={gift.end_date ? formatDateOnly(gift.end_date) : "—"} changed={giftChanged("end_date")} />
                <Row label="Status" value={gift.status} />
                {(gift.offer_conditions_en || gift.offer_conditions_nl) && (
                  <div className="pt-1">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-muted-fg mb-1">
                      Offer conditions {giftChanged("offer_conditions_en") || giftChanged("offer_conditions_nl") ? "(changed)" : ""}
                    </p>
                    <p className="text-xs text-charcoal whitespace-pre-wrap">{gift.offer_conditions_en || gift.offer_conditions_nl}</p>
                  </div>
                )}
                {gift.type === "offer" && (
                  <div className="pt-3">
                    <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-fg">t.w.v. verification (Admin)</p>
                    <OfferReferenceValuePanel key={gift.id} gift={gift} partnerId={partnerId} />
                  </div>
                )}
                {/* Admin classifies the first Gift here; approval needs at least one active category. */}
                <div className="pt-3">
                  <p className="mb-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-fg">Classification (Admin)</p>
                  {/* The business picks no category: this panel is the only place one is set, and Approve is refused without it. */}
                  <p className="mb-1.5 text-xs text-muted-fg">Choose the category for this Gift. Required before you can approve.</p>
                  <GiftClassificationPanel key={gift.id} giftId={gift.id} compact />
                </div>
              </>
            )
          ) : (
            <p className="text-xs text-muted-fg">No Gift found.</p>
          )}
        </Section>

        <SubscriptionSection partnerId={partnerId} subscription={data.subscription} />

        <Section title="Verification">
          {/* Direct user bug fix (2026-09-15) — "looks glitchy": these two
              checkboxes used to share one mutation's `isPending` (ticking
              either disabled BOTH) and showed no feedback until the
              invalidated query refetched, so the check mark didn't move
              until the round trip finished. useUpdatePartnerVerification
              now applies an optimistic update (usePartners.js's own
              comment has the full writeup) so the check mark flips
              instantly; `isSavingPhone`/`isSavingInPerson` (from the
              mutation's own `variables`, not just `isPending`) show a small
              per-checkbox spinner and disable ONLY the one actually being
              saved, not its sibling. */}
          <label className="flex items-center gap-2 text-xs text-charcoal cursor-pointer">
            <Checkbox
              checked={!!partner.phone_verified}
              onCheckedChange={(checked) => updateVerification.mutate({ phone_verified: !!checked })}
              disabled={isSavingPhone}
            />
            Phone verified
            {isSavingPhone && <Loader2 className="size-3 animate-spin text-muted-fg" aria-hidden="true" />}
          </label>
          <label className="flex items-center gap-2 text-xs text-charcoal cursor-pointer">
            <Checkbox
              checked={!!partner.in_person_verified}
              onCheckedChange={(checked) => updateVerification.mutate({ in_person_verified: !!checked })}
              disabled={isSavingInPerson}
            />
            In-person verified
            {isSavingInPerson && <Loader2 className="size-3 animate-spin text-muted-fg" aria-hidden="true" />}
          </label>
          <div className="pt-1 space-y-1.5">
            <Textarea
              value={note}
              onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={() => { if (noteDraft != null && noteDraft !== partner.verification_note) updateVerification.mutate({ verification_note: noteDraft }); }}
              placeholder="Internal verification note (not shown to the business)"
              rows={2}
              className="text-xs"
            />
          </div>
        </Section>

        {/* Critical Blocker #2 — the real "Payout details" control now
            lives ABOVE, right after ReadOnlyStatusNotice/PaidAwaiting
            ActivationPanel (see PayoutDetailsSection), not here — this was
            the old read-mostly copy (Approve only, no Request-changes
            action), removed rather than left as a second, drifting place
            to view/act on the exact same data. */}

        {reviews?.length > 1 && (
          <Section title={`Revision history (${reviews.length})`}>
            <div className="space-y-2">
              {reviews.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 border-b border-border pb-2 last:border-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-charcoal">Revision {r.revision}</p>
                    <p className="truncate text-[10px] text-muted-fg">{formatDateTime(r.submitted_at)}{r.resolved_at ? ` · resolved ${formatDateTime(r.resolved_at)}` : ""}</p>
                    {r.note && <p className="mt-0.5 text-[10px] text-muted-fg italic">&ldquo;{r.note}&rdquo;</p>}
                  </div>
                  <span className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${REVIEW_STATUS_STYLE[r.status] ?? "bg-muted text-muted-fg border-border"}`}>
                    {r.status}
                  </span>
                </div>
              ))}
            </div>
          </Section>
        )}

        {auditHistory?.length > 0 && (
          <Section title={`Audit history (${auditHistory.length})`}>
            <div className="space-y-2">
              {auditHistory.map((event, i) => (
                <button
                  key={`${event.action}-${event.created_at}-${i}`}
                  type="button"
                  onClick={() => setSelectedAuditEvent(event)}
                  className="flex w-full items-center justify-between gap-3 border-b border-border pb-2 text-left last:border-0 last:pb-0 hover:bg-surface-muted"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-charcoal">{event.entity_label}</p>
                    <p className="truncate text-[10px] text-muted-fg">
                      {formatDateTime(event.created_at)} · {event.actor_email ?? "system"}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-muted-fg">{event.action}</span>
                </button>
              ))}
            </div>
          </Section>
        )}

        {actionError && <p className="text-xs text-destructive">{actionError}</p>}

        {isInReview && (
          <div className="rounded-lg border border-border bg-surface p-4">
            <PartnerOfferPicker value={offerMonths} onChange={setOfferMonths} reason={offerReason} onReasonChange={setOfferReason} disabled={approve.isPending} />
          </div>
        )}

        {isInReview && blockedByReference && <p className="text-xs font-medium text-destructive" data-testid="approve-blocked-reason">{offerBlock.reason}</p>}
        {isInReview && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={openApproveConfirm}
              disabled={!canApprove || approve.isPending}
              title={blockedByReference ? offerBlock.reason : !canApprove ? "Verify by phone or in person first" : undefined}
              className="flex-1 rounded-lg bg-success px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-opacity"
            >
              {approve.isPending ? "Approving…" : "Approve"}
            </button>
            <button
              onClick={openChangesConfirm}
              disabled={requestChanges.isPending}
              className="flex-1 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-60 cursor-pointer transition-colors"
            >
              Request changes
            </button>
            <button
              onClick={openRejectConfirm}
              disabled={reject.isPending}
              className="flex-1 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm font-medium text-destructive hover:bg-destructive/20 disabled:opacity-60 cursor-pointer transition-colors"
            >
              Reject
            </button>
          </div>
        )}

        {(partner.onboarding_status === "approved_awaiting_payment" || partner.onboarding_status === "paid_awaiting_activation") && (
          <div className="flex items-center justify-between rounded-lg border border-border bg-surface p-3">
            <div className="text-xs text-muted-fg">
              Need the business to make changes to their profile, Gift, or payout details?
            </div>
            <button
              onClick={openChangesConfirm}
              disabled={requestChanges.isPending}
              className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-60 cursor-pointer transition-colors"
            >
              Request changes
            </button>
          </div>
        )}
      </div>

      <Dialog open={approveConfirmOpen} onOpenChange={(v) => { if (!approve.isPending) setApproveConfirmOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Approve this business?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">
            This moves the business to &ldquo;Awaiting payment&rdquo; — they&apos;ll be able to choose a plan and pay. Locked business/Gift fields take effect immediately.
          </p>
          <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm text-charcoal" data-testid="approve-offer-summary">
            Partner offer: <strong>{offerLabel(offerMonths)}</strong> (<OfferAmount freeMonths={offerMonths} />)
            {offerMonths > 0 ? " — the business receives its personal offer by email and sees only this offer in Step 4." : " — the existing €99 payment page."}
          </p>
          <TranslationConfirm checked={translationsOk} onChange={setTranslationsOk} hint="Use Edit on the First Gift section above to add or correct the NL / EN text." />
          {actionError && <p className="text-sm text-destructive">{actionError}</p>}
          <div className="flex justify-end gap-2 mt-2">
            <button onClick={() => setApproveConfirmOpen(false)} disabled={approve.isPending} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
              Cancel
            </button>
            <button onClick={handleApprove} disabled={approve.isPending || !translationsOk} className="rounded-lg bg-success px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer" data-testid="onboarding-approve-confirm">
              {approve.isPending ? "Approving…" : "Approve & send to payment"}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={changesConfirmOpen} onOpenChange={(v) => { if (!requestChanges.isPending) setChangesConfirmOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Request changes?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">The business will see this note and can edit + resubmit. A note is required.</p>
          <Textarea value={changesNote} onChange={(e) => setChangesNote(e.target.value)} placeholder="What needs to change? (required)" rows={3} />
          {actionError && <p className="text-sm text-destructive">{actionError}</p>}
          <div className="flex justify-end gap-2 mt-2">
            <button onClick={() => setChangesConfirmOpen(false)} disabled={requestChanges.isPending} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
              Cancel
            </button>
            <button onClick={handleRequestChanges} disabled={requestChanges.isPending || !changesNote.trim()} className="rounded-lg bg-gold px-3 py-1.5 text-sm font-medium text-black hover:bg-gold-hover disabled:opacity-50 cursor-pointer">
              {requestChanges.isPending ? "Sending…" : "Request changes"}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={rejectConfirmOpen} onOpenChange={(v) => { if (!reject.isPending) setRejectConfirmOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reject this application?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">This is terminal — the business cannot resubmit. A reason is required:</p>
          <Textarea value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} placeholder="Why is this being rejected? (required)" rows={3} />
          {actionError && <p className="text-sm text-destructive">{actionError}</p>}
          <div className="flex justify-end gap-2 mt-2">
            <button onClick={() => setRejectConfirmOpen(false)} disabled={reject.isPending} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
              Cancel
            </button>
            <button onClick={handleReject} disabled={reject.isPending || !rejectNote.trim()} className="rounded-lg bg-destructive px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer">
              {reject.isPending ? "Rejecting…" : "Reject"}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={reopenConfirmOpen} onOpenChange={(v) => { if (!reopen.isPending) setReopenConfirmOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reopen this application?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">
            Puts this business back into &ldquo;In review&rdquo; so you can approve, request changes, or reject it again —
            use this once you&apos;ve confirmed with the business directly (a call, an email) that the rejection should be
            reconsidered.
          </p>
          {actionError && <p className="text-sm text-destructive">{actionError}</p>}
          <div className="flex justify-end gap-2 mt-2">
            <button onClick={() => setReopenConfirmOpen(false)} disabled={reopen.isPending} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
              Cancel
            </button>
            <button onClick={handleReopen} disabled={reopen.isPending} className="rounded-lg bg-charcoal px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer">
              {reopen.isPending ? "Reopening…" : "Reopen for review"}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <GiveAuditDetailSheet event={selectedAuditEvent} onOpenChange={(open) => { if (!open) setSelectedAuditEvent(null); }} />
    </>
  );
}
