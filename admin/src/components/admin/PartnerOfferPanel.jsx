"use client";

/**
 * Selected Partners (client brief 15 Dec 2026, V3): the business's assigned offer after approval. Shows the current
 * (payable) or paid offer, every version, and the offer emails with "Send again". Before payment Admin can deliberately
 * reissue the offer; after payment the fee is locked and only shown.
 */
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePartnerOffer, useReissueOffer, useResendOfferEmail } from "@/hooks/useSelectedPartners";
import { PartnerOfferPicker, eur, offerLabel } from "./PartnerOfferPicker";

const EMAIL_LABEL = { approval: "Personal offer email", reminder_1: "Reminder 1", reminder_2: "Reminder 2" };
const EMAIL_TONE = {
  sent: "bg-green-50 text-green-700 border-green-200",
  failed: "bg-red-50 text-red-700 border-red-200",
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  sending: "bg-amber-50 text-amber-800 border-amber-200",
  skipped: "bg-surface-muted text-muted-fg border-border",
};
const fmt = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

const REISSUE_ERRORS = {
  payment_in_progress: "A payment for the current offer is still being processed at Mollie. Try again once it has finished.",
  already_paid: "This business has already paid. Its annual fee is locked.",
  invalid_status: "An offer can only be assigned after approval and before payment, or to a live business whose subscription has ended.",
  subscription_active: "This business still has an active subscription. A new offer can be assigned once it has ended.",
};

export function PartnerOfferPanel({ partnerId, onboardingStatus }) {
  const { data, isLoading, isError } = usePartnerOffer(partnerId);
  const reissue = useReissueOffer(partnerId);
  const resend = useResendOfferEmail();
  const [open, setOpen] = useState(false);
  const [months, setMonths] = useState(0);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  if (isLoading) return <div className="rounded-lg border border-border bg-surface p-3 text-xs text-muted-fg">Loading partner offer…</div>;
  if (isError || !data) return <div className="rounded-lg border border-border bg-surface p-3 text-xs text-destructive">Could not load the partner offer.</div>;

  // A business whose subscription ended (rejoin) shows the new offer if Admin assigned one, else its old, ended one.
  const offer = data.rejoin ? (data.current ?? data.paid) : (data.paid ?? data.current);
  const canReissue = data.can_assign ?? (onboardingStatus === "approved_awaiting_payment" && !data.paid);

  const startReissue = () => { setMonths(data.current?.free_months ?? 0); setReason(""); setError(""); setOpen(true); };
  const confirmReissue = async () => {
    setError("");
    try {
      await reissue.mutateAsync({ freeMonths: months, reason });
      setOpen(false);
    } catch (err) {
      setError(REISSUE_ERRORS[err?.data?.error ?? err?.error] ?? err?.message ?? "Could not reissue the offer.");
    }
  };

  return (
    <section className="space-y-3 rounded-lg border border-border bg-surface p-4" data-testid="partner-offer-panel">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-fg">Partner offer</p>
          {offer ? (
            <>
              <p className="text-sm font-semibold text-charcoal" data-testid="partner-offer-name">{offerLabel(offer.free_months)}</p>
              <p className="text-xs text-muted-fg">
                {eur(offer.annual_fee_cents)} / year excl. VAT · {eur(offer.total_cents)} incl. VAT · version {offer.version}
                {data.rejoin ? (data.current ? " · awaiting payment" : " · subscription ended") : data.paid ? ` · locked ${fmt(offer.locked_at)}` : " · awaiting payment"}
              </p>
              {data.rejoin && !data.current && <p className="text-xs text-muted-fg" data-testid="offer-rejoin-note">Subscription ended: rejoining is at the Standard rate unless you assign a new offer.</p>}
            </>
          ) : (
            <p className="text-sm text-charcoal">Standard (approved before partner offers existed)</p>
          )}
        </div>
        {canReissue && (
          <button type="button" onClick={startReissue} data-testid="offer-reissue-open" className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-surface-muted cursor-pointer">
            {data.rejoin ? "Assign new offer" : "Reissue offer"}
          </button>
        )}
      </div>

      {data.emails.length > 0 && (
        <div className="space-y-1.5" data-testid="offer-emails">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-fg">Emails</p>
          {data.emails.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-1.5 text-xs last:border-0">
              <span className="text-charcoal">{EMAIL_LABEL[e.kind] ?? e.kind}</span>
              <span className="flex items-center gap-2">
                <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${EMAIL_TONE[e.status] ?? ""}`}>{e.status}</span>
                <span className="text-muted-fg">{fmt(e.sent_at ?? e.updated_at)}{e.attempts > 1 ? ` · ${e.attempts} attempts` : ""}</span>
                {["sent", "failed"].includes(e.status) && (
                  <button type="button" disabled={resend.isPending} onClick={() => resend.mutate(e.id)} className="rounded border border-border px-2 py-0.5 text-[11px] font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
                    Send again
                  </button>
                )}
              </span>
              {e.status === "failed" && e.last_error && <p className="w-full text-[11px] text-destructive">{e.last_error}</p>}
            </div>
          ))}
        </div>
      )}

      {data.versions.length > 1 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-fg">Offer history ({data.versions.length} versions)</summary>
          <ul className="mt-1.5 space-y-1">
            {data.versions.map((v) => (
              <li key={v.id} className="text-charcoal">
                v{v.version} · {offerLabel(v.free_months)} · {eur(v.annual_fee_cents)} · {v.status} · {fmt(v.assigned_at)}{v.reason ? ` · “${v.reason}”` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}

      <Dialog open={open} onOpenChange={(v) => { if (!reissue.isPending) setOpen(v); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Reissue the partner offer?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">
            Any unfinished payment for the current offer is cancelled first. The business then sees only the new offer in Step 4
            {months > 0 ? " and receives the corrected offer email." : "."}
          </p>
          <PartnerOfferPicker value={months} onChange={setMonths} reason={reason} onReasonChange={setReason} disabled={reissue.isPending} name="reissue-offer" />
          {error && <p className="text-sm text-destructive" data-testid="offer-reissue-error">{error}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} disabled={reissue.isPending} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">Cancel</button>
            <button
              type="button"
              onClick={confirmReissue}
              disabled={reissue.isPending || months === data.current?.free_months}
              data-testid="offer-reissue-confirm"
              className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {reissue.isPending ? "Reissuing…" : "Reissue offer"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
