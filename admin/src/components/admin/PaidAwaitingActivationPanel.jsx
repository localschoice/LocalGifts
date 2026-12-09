"use client";

/**
 * Onboarding Admin (Track 04, TASK 5) — the real `paid_awaiting_activation`
 * view (board screens 06-08: "Wacht op betaling"/"Klaar voor activatie"/
 * "Confirmatie"). Replaces the one-line placeholder TASK 4 left in
 * `ReadOnlyStatusNotice()`.
 *
 * The entire backend for this task already exists and is already verified
 * (TASK 1's `confirmGoLive`, `smoke-test-onboarding-go-live.js` 31/33) —
 * this component only calls it. No guard logic is reimplemented here: the
 * checklist below is a PREVIEW derived from the same detail payload TASK 4
 * already fetches (cheap, client-side, best-effort), never the actual
 * check — the real check is the server's response to the Confirm Go Live
 * click. Per this task's own brief: "don't over-build a parallel
 * guard-evaluation implementation in the frontend."
 *
 * Pre-launch QA fix (point 11) — `businessAndGiftNotBlocked` and the payout
 * half of `payoutAndLocationValid` used to be always-pass stubs (no real
 * data backed them). Both now reflect real data the backend guard itself
 * reads (`partners.active`, `partner_payout_details.verification_status`)
 * — see admin.partners.service.js:confirmGoLive's own doc comment for why
 * these were real, already-wired mechanisms that just weren't connected to
 * this guard yet, not newly invented ones.
 *
 * One guard is still not cheaply derivable client-side, shown as "Checked
 * when you confirm" rather than guessed at:
 *   - `gift_invalid` (validateGiftForPublish) — this is a real backend
 *     safety check but not one of the contract's 9 named `activationGuards`
 *     (it's `confirmGoLive`'s own extra defensive check reusing the same
 *     function `activateSubscription` used to), and re-deriving its exact
 *     field-completeness rules client-side would be exactly the "parallel
 *     implementation" this task's brief warns against — left to the real
 *     action's own error response.
 */
import { useState } from "react";
import { CheckCircle2, XCircle, HelpCircle, Loader2, PartyPopper } from "lucide-react";
import { useConfirmGoLive, useAcceptCurrentOnboardingData } from "@/hooks/usePartners";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDateTime, formatDateOnly } from "@/utils";
import { MollieStatusRows, mollieStateLabel } from "./MollieConnectionStatus";

function hasFiniteCoordinates(coordinates) {
  return Number.isFinite(coordinates?.lat) && Number.isFinite(coordinates?.lng);
}

const PLAN_LABEL = { day_one: "Day One", regular: "Regular" };

const FIELD_LABEL = {
  name: "Name", category: "Category", main_category_id: "Main category", address: "Address",
  city_id: "City", coordinates: "Coordinates", price_cents: "Price", value_cents: "Value",
  offer_conditions_nl: "Conditions (NL)", offer_conditions_en: "Conditions (EN)",
  validity_days: "Validity (days)", end_date: "End date",
};

// One readable value for a before/after diff row ("none" for empty, euros for
// cents, a date for end_date) — admins need to see WHAT changed, not just which
// column.
function formatDiffValue(field, value) {
  if (value === null || value === undefined || value === "") return "none";
  if (field.endsWith("_cents")) return `€${(value / 100).toFixed(2)}`;
  if (field === "end_date") return formatDateOnly(value);
  if (field === "coordinates") return `${value.lat}, ${value.lng}`;
  if (field.endsWith("_id")) return "changed";
  return String(value);
}

function describeDiff(d) {
  return `${d.entity === "gift" ? "Gift" : "Business"} ${FIELD_LABEL[d.field] ?? d.field}: ${formatDiffValue(d.field, d.before)} → ${formatDiffValue(d.field, d.after)}`;
}

// Real, distinct error codes confirmGoLive actually returns (admin.
// partners.service.js's own doc comment) — mapped to a human message here
// so a per-guard failure shows something specific, not a generic "something
// went wrong" (this task's own explicit point of building a checklist).
const GUARD_ERROR_MESSAGE = {
  not_paid_awaiting_activation: "This business is no longer in the paid_awaiting_activation state — refresh to see its current status.",
  already_live: "This business is already live.",
  no_approved_review: "No approved review was found for this business.",
  gift_not_approved: "The onboarding Gift has not been approved as part of this review.",
  revision_mismatch: "The approved business/Gift data no longer matches what was approved — accept the changes below, or request a fresh review, before going live.",
  not_verified: "This business has not been phone- or in-person-verified.",
  subscription_not_active: "The subscription is not active.",
  location_invalid: "This location does not have valid, geocoded coordinates.",
  payout_not_verified: "This business has not submitted admin-verified payout details yet.",
  mollie_not_ready: "This business has not connected a Mollie account that can receive payments yet.",
  business_blocked: "This business has been deactivated by an admin.",
  gift_invalid: "The onboarding Gift failed a publish-readiness check.",
};

/**
 * Derives the 9 activationGuards' preview state from the SAME detail
 * payload TASK 4 already fetches — see this file's own doc comment on why
 * this is a preview, not the real check.
 */
function deriveChecklist(data) {
  const { partner, location, changed_since_submission: changes, latest_review: latestReview, subscription, payout_details: payoutDetails, mollie } = data;
  // Mollie Connect (8 Dec 2026): after the switch-over the server checks a ready Mollie connection (`mollie_not_ready`) INSTEAD of
  // verified payout details. Before it, the Mollie row is shown for information only and never blocks the button.
  const mollieGates = !!mollie?.switch_active;
  const approvedReview = data.reviews?.find((r) => r.status === "approved");

  return [
    {
      key: "state",
      label: "Payment confirmed",
      status: partner.onboarding_status === "paid_awaiting_activation" ? "pass" : "fail",
    },
    {
      key: "revision_match",
      label: "Approved data still matches current data",
      status: changes ? (changes.hasChanges ? "fail" : "pass") : "unknown",
      detail: changes?.hasChanges
        ? (changes.diffs?.length ? changes.diffs.map(describeDiff).join("; ") : [...(changes.location ?? []), ...(changes.gift ?? [])].join(", "))
        : undefined,
    },
    {
      key: "business_approved",
      label: "Business + first Gift approved",
      status: approvedReview ? "pass" : "fail",
      detail: approvedReview ? `Revision ${approvedReview.revision}` : undefined,
    },
    {
      key: "verified",
      label: "Phone- or in-person-verified",
      status: partner.phone_verified || partner.in_person_verified ? "pass" : "fail",
    },
    {
      key: "subscription_active",
      label: "Subscription active (Mollie)",
      status: subscription ? (subscription.status === "active" ? "pass" : "fail") : "unknown",
      detail: subscription ? `${PLAN_LABEL[subscription.plan_type] ?? subscription.plan_type} · ${subscription.status}` : "No subscription found",
    },
    {
      key: "location_valid",
      label: "Location has valid coordinates",
      status: location ? (hasFiniteCoordinates(location.coordinates) ? "pass" : "fail") : "unknown",
    },
    {
      key: "mollie_ready",
      label: "Mollie account ready",
      status: mollie?.ready ? "pass" : mollieGates ? "fail" : "unknown",
      detail: mollie
        ? `${mollieStateLabel(mollie)}${mollieGates ? "" : " · required from the switch-over date"}`
        : "Mollie status unavailable.",
    },
    ...(mollieGates ? [] : [{
      key: "payout_verified",
      label: "Payout details verified",
      status: payoutDetails?.verification_status === "verified" ? "pass" : "fail",
      detail: !payoutDetails
        ? "No payout details submitted yet."
        : payoutDetails.verification_status === "verified"
          ? undefined
          : "Submitted, awaiting admin verification — see Payouts.",
    }]),
    {
      key: "not_blocked",
      label: "Business not blocked",
      status: partner.active === false ? "fail" : "pass",
      detail: partner.active === false ? "This business has been deactivated (toggle it active again to proceed)." : undefined,
    },
    {
      key: "not_already_live",
      label: "Not already live",
      status: partner.onboarding_status !== "live" ? "pass" : "fail",
    },
    {
      key: "gift_publishable",
      label: "Gift passes publish-readiness check",
      status: "unknown",
      detail: "Checked when you confirm.",
    },
  ];
}

function ChecklistRow({ row }) {
  const icon = row.status === "pass"
    ? <CheckCircle2 className="size-4 text-success shrink-0" aria-hidden="true" />
    : row.status === "fail"
      ? <XCircle className="size-4 text-destructive shrink-0" aria-hidden="true" />
      : <HelpCircle className="size-4 text-muted-fg shrink-0" aria-hidden="true" />;

  return (
    <div className="flex items-start gap-2 py-1.5">
      {icon}
      <div className="min-w-0">
        <p className="text-xs text-charcoal">{row.label}</p>
        {row.detail && <p className="text-[10px] text-muted-fg">{row.detail}</p>}
      </div>
    </div>
  );
}

export function PaidAwaitingActivationPanel({ partnerId, data }) {
  const confirmGoLive = useConfirmGoLive(partnerId);
  const acceptChanges = useAcceptCurrentOnboardingData(partnerId);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [justWentLive, setJustWentLive] = useState(false);

  const { subscription, latest_paid_invoice: invoice } = data;
  const checklist = deriveChecklist(data);
  const anyKnownFailure = checklist.some((r) => r.status === "fail");
  const changeDiffs = data.changed_since_submission?.hasChanges ? (data.changed_since_submission.diffs ?? []) : [];

  const handleAccept = async () => {
    setErrorMessage("");
    try {
      await acceptChanges.mutateAsync();
      setAcceptOpen(false);
    } catch (err) {
      setAcceptOpen(false);
      setErrorMessage(err.data?.message ?? err.message ?? "Could not accept the changes.");
    }
  };

  const handleConfirm = async () => {
    setErrorMessage("");
    try {
      const correlationId = `admin-ui-${Date.now()}`;
      const result = await confirmGoLive.mutateAsync(correlationId);
      // TASK 5's own explicit rule: trust the REFETCHED server state (the
      // mutation hook's `onSettled` above already invalidates+refetches
      // unconditionally), not just this resolved value — but a genuinely
      // successful response IS real confirmation to show the "Live"
      // celebration immediately, no need to wait an extra round-trip for
      // that. If this call instead throws below, we do NOT assume failure —
      // see the catch block's own comment.
      if (result?.onboarding_status === "live") {
        setJustWentLive(true);
      }
      setConfirmOpen(false);
    } catch (err) {
      // Per this task's own §2a: a network error AFTER a real server-side
      // success is possible even though confirmGoLive's own write is
      // atomic. Don't tell the admin "not live" here — the mutation's
      // `onSettled` already triggered a refetch of the real server state;
      // if it actually succeeded, the next render (partner.onboarding_status
      // === 'live', handled by the parent page) will show that, overriding
      // this error. This message is shown only until that refetch lands, in
      // case it turns out to be a real, unambiguous guard failure.
      const code = err.data?.error;
      // Close the dialog so the message below is visible (it rendered behind the open dialog's overlay before).
      setConfirmOpen(false);
      setErrorMessage(GUARD_ERROR_MESSAGE[code] ?? err.data?.message ?? err.message ?? "Could not confirm go-live. Refreshing to check the real current state…");
    }
  };

  if (justWentLive) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-success/30 bg-success/10 p-6 text-center">
        <PartyPopper className="size-8 text-success" aria-hidden="true" />
        <p className="text-sm font-medium text-charcoal">This business is now live.</p>
        <p className="text-xs text-muted-fg">The Gift is published, the location is active, and the Gifts capability has been granted — all in one atomic step.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Payment summary — board screen 07's "Betaald via Mollie" row */}
      <div className="rounded-lg border border-border bg-surface p-4 space-y-1.5">
        <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-fg">Payment</p>
        {subscription ? (
          <>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-fg">Plan</span>
              <span className="font-medium text-charcoal">{PLAN_LABEL[subscription.plan_type] ?? subscription.plan_type}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-fg">Amount</span>
              <span className="font-medium text-charcoal">€{(subscription.price_cents / 100).toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-fg">Paid via</span>
              <span className="font-medium text-charcoal">Mollie{invoice?.mollie_payment_id ? ` · ${invoice.mollie_payment_id}` : ""}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-fg">Paid at</span>
              <span className="font-medium text-charcoal">{formatDateTime(invoice?.paid_at)}</span>
            </div>
          </>
        ) : (
          <p className="text-xs text-muted-fg">No subscription found.</p>
        )}
      </div>

      {/* Mollie Connect (8 Dec 2026): the business's own Mollie connection, from the review detail's `mollie` */}
      <div className="rounded-lg border border-border bg-surface p-4" data-testid="admin-golive-mollie">
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Mollie</p>
        <MollieStatusRows status={data.mollie} />
      </div>

      {/* Activation checklist — one row per real guard, a preview only */}
      <div className="rounded-lg border border-border bg-surface p-4">
        <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-fg">Activation checklist</p>
        <p className="mb-2 text-[10px] text-muted-fg">A preview — the button click is the real check.</p>
        <div className="divide-y divide-border">
          {checklist.map((row) => <ChecklistRow key={row.key} row={row} />)}
        </div>
      </div>

      {errorMessage && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{errorMessage}</p>
      )}

      {/* Direct user report ("the go live button is active... if i click
          confirm it will go live while the payout details still pending")
          — the REAL guard was always correctly enforced server-side (this
          click was already proven to fail, not silently succeed), but the
          button staying fully clickable while a known guard (e.g. payout
          not yet verified) would certainly fail read as "this is ready to
          go" and caused real, reasonable confusion. Now genuinely disabled
          for any KNOWN checklist failure, with the specific reason(s)
          spelled out inline (not just a hover tooltip, which is easy to
          miss) — the server-side check in handleConfirm above remains the
          real, authoritative guard either way; this is purely a clearer
          "don't even try yet" signal, not a second guard implementation. */}
      {anyKnownFailure && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <p className="font-medium">Not ready to go live yet:</p>
          <ul className="mt-1 list-inside list-disc space-y-0.5">
            {checklist.filter((r) => r.status === "fail").map((r) => (
              <li key={r.key}>{r.label}{r.detail ? ` — ${r.detail}` : ""}</li>
            ))}
          </ul>
          {changeDiffs.length > 0 && (
            <div className="mt-3 border-t border-amber-200 pt-2">
              <p>These details were changed after approval. If the change was intended (e.g. made by an admin), accept it to record it as the approved version.</p>
              <button
                onClick={() => setAcceptOpen(true)}
                className="mt-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 cursor-pointer"
              >
                Accept changes
              </button>
            </div>
          )}
        </div>
      )}

      <button
        onClick={() => { setErrorMessage(""); setConfirmOpen(true); }}
        disabled={confirmGoLive.isPending || anyKnownFailure}
        title={anyKnownFailure ? "Resolve the items listed above first — this business is not ready to go live." : undefined}
        className="w-full rounded-lg bg-success px-4 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer transition-opacity"
      >
        {confirmGoLive.isPending ? (
          <span className="flex items-center justify-center gap-2"><Loader2 className="size-4 animate-spin" /> Confirming…</span>
        ) : (
          "Confirm Go Live"
        )}
      </button>

      <Dialog open={acceptOpen} onOpenChange={(v) => { if (!acceptChanges.isPending) setAcceptOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Accept changes made after approval?</DialogTitle>
          </DialogHeader>
          <ul className="list-inside list-disc space-y-0.5 text-sm text-charcoal">
            {changeDiffs.map((d) => <li key={`${d.entity}.${d.field}`}>{describeDiff(d)}</li>)}
          </ul>
          <p className="text-sm text-muted-fg">
            This records the current details as a new approved revision. The original approval stays in the history, and this action is logged under your name.
          </p>
          <div className="flex justify-end gap-2 mt-2">
            <button onClick={() => setAcceptOpen(false)} disabled={acceptChanges.isPending} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
              Cancel
            </button>
            <button onClick={handleAccept} disabled={acceptChanges.isPending} className="rounded-lg bg-charcoal px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer">
              {acceptChanges.isPending ? "Accepting…" : "Accept changes"}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmOpen} onOpenChange={(v) => { if (!confirmGoLive.isPending) setConfirmOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Confirm go-live?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">
            This publishes the Gift, makes the business active, and grants the Gifts capability — all in one atomic step. This cannot be undone from here.
          </p>
          <div className="flex justify-end gap-2 mt-2">
            <button onClick={() => setConfirmOpen(false)} disabled={confirmGoLive.isPending} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
              Cancel
            </button>
            <button onClick={handleConfirm} disabled={confirmGoLive.isPending} className="rounded-lg bg-success px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer">
              {confirmGoLive.isPending ? "Confirming…" : "Confirm go-live"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
