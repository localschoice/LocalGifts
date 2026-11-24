"use client";

/**
 * Voucher Strategy 1.0: Admin verifies an Offer's t.w.v. during Gift review. Used by both review flows (Review Detail's First Gift section
 * and the Gift review sheet). The card colour comes from the verified t.w.v.; the sale price is shown only for comparison and never
 * reaches the resolver. Approval itself is gated by the parent (offerReferenceState) and again by the server.
 */
import { useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useVerifyGiftReferenceValue, useClearGiftReferenceValue } from "@/hooks/useLg";
import { offerReferenceState, parseEuroToCents, resolveVoucherTheme, VOUCHER_THEME_LABEL, VOUCHER_THEME_SWATCH } from "@/lib/voucherTheme";
import { formatDateTime } from "@/utils";

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");

function ThemeChip({ theme }) {
  if (!theme) return <span className="text-xs text-muted-fg">No colour yet</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-charcoal" data-testid="reference-value-theme">
      <span className="size-3 rounded-full border border-border" style={{ backgroundColor: VOUCHER_THEME_SWATCH[theme] }} aria-hidden="true" />
      {VOUCHER_THEME_LABEL[theme]}
    </span>
  );
}

function Line({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5 text-xs">
      <span className="text-muted-fg">{label}</span>
      <span className="text-right font-medium text-charcoal">{children}</span>
    </div>
  );
}

/**
 * @param {{ gift: object, editable?: boolean, partnerId?: string, onChanged?: (fields: object) => void }} props
 *   onChanged receives the new reference fields, for parents holding a snapshot of the Gift rather than a live query.
 */
export default function OfferReferenceValuePanel({ gift, editable = true, partnerId, onChanged }) {
  const verify = useVerifyGiftReferenceValue(partnerId);
  const clear = useClearGiftReferenceValue(partnerId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(null); // null = untouched, shows the entered value
  const [confirmCents, setConfirmCents] = useState(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [formError, setFormError] = useState("");

  const state = offerReferenceState(gift);
  const entered = gift.reference_value_cents ?? null;
  const isVerified = state.code === "verified";
  const showForm = editable && (editing || !isVerified);
  const statusStyle = isVerified ? "border-success/30 bg-success/5" : "border-amber-200 bg-amber-50";

  const draftValue = draft ?? (entered != null ? (entered / 100).toFixed(2) : "");

  const review = () => {
    setFormError("");
    const cents = parseEuroToCents(draftValue);
    if (cents == null) return setFormError("Enter the t.w.v. in euros, for example 79.00.");
    if (gift.price_cents != null && cents < gift.price_cents) return setFormError(`The t.w.v. cannot be below the sale price (${euros(gift.price_cents)}).`);
    setConfirmCents(cents);
  };

  const handleVerify = async () => {
    setFormError("");
    try {
      await verify.mutateAsync({ giftId: gift.id, referenceValueCents: confirmCents });
      onChanged?.({ reference_value_cents: confirmCents, reference_value_verified_at: new Date().toISOString() });
      setConfirmCents(null);
      setEditing(false);
      setDraft(null);
    } catch (err) {
      setConfirmCents(null);
      setFormError(err.data?.message ?? err.message ?? "Could not verify the t.w.v.");
    }
  };

  const handleClear = async () => {
    setFormError("");
    try {
      await clear.mutateAsync({ giftId: gift.id });
      onChanged?.({ reference_value_verified_at: null });
      setClearOpen(false);
    } catch (err) {
      setClearOpen(false);
      setFormError(err.data?.message ?? err.message ?? "Could not clear the verification.");
    }
  };

  return (
    <div className={`rounded-lg border p-3 ${statusStyle}`} data-testid="offer-reference-panel" data-state={state.code}>
      <p className="flex items-center gap-1.5 text-xs font-medium text-charcoal">
        {isVerified
          ? <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-hidden="true" />
          : <AlertTriangle className="size-3.5 shrink-0 text-amber-700" aria-hidden="true" />}
        {isVerified ? "t.w.v. verified" : state.code === "missing" ? "t.w.v. missing" : state.code === "invalid" ? "t.w.v. invalid" : "t.w.v. not verified"}
      </p>

      <div className="mt-2 divide-y divide-border/60">
        <Line label="Sale price (not used for colour)">{euros(gift.price_cents)}</Line>
        <Line label="t.w.v. (reference value)">{euros(entered)}</Line>
        <Line label={isVerified ? "Card colour" : "Card colour after verification"}>
          <ThemeChip theme={state.code === "invalid" ? null : resolveVoucherTheme(entered)} />
        </Line>
        {gift.reference_value_verified_at && <Line label="Verified on">{formatDateTime(gift.reference_value_verified_at)}</Line>}
      </div>

      {showForm && (
        <div className="mt-3 space-y-1.5">
          <label htmlFor={`twv-${gift.id}`} className="block text-xs text-muted-fg">Verified t.w.v. (€): check it against the business&apos;s real price list or website</label>
          <div className="flex items-center gap-2">
            <Input
              id={`twv-${gift.id}`}
              inputMode="decimal"
              value={draftValue}
              onChange={(e) => { setDraft(e.target.value); setFormError(""); }}
              placeholder="79.00"
              className="text-sm"
            />
            <Button type="button" size="sm" className="shrink-0 cursor-pointer" onClick={review} disabled={verify.isPending}>
              {entered != null && parseEuroToCents(draftValue) === entered ? "Verify" : "Correct & verify"}
            </Button>
            {editing && (
              <Button type="button" size="sm" variant="outline" className="shrink-0 cursor-pointer" onClick={() => { setEditing(false); setDraft(null); setFormError(""); }}>Cancel</Button>
            )}
          </div>
        </div>
      )}

      {editable && isVerified && !editing && (
        <div className="mt-2 flex items-center gap-3">
          <button type="button" onClick={() => setEditing(true)} className="text-xs font-medium text-primary hover:underline cursor-pointer">Correct</button>
          <button type="button" onClick={() => setClearOpen(true)} className="text-xs font-medium text-muted-fg hover:text-charcoal hover:underline cursor-pointer">Clear verification</button>
        </div>
      )}

      {formError && <p className="mt-2 text-xs text-destructive">{formError}</p>}

      <Dialog open={confirmCents != null} onOpenChange={(v) => { if (!v && !verify.isPending) setConfirmCents(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Verify this t.w.v.?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">
            You confirm {euros(confirmCents)} is the genuine value of this Offer. It is printed on the card and sets its colour: <strong className="text-charcoal">{VOUCHER_THEME_LABEL[resolveVoucherTheme(confirmCents)]}</strong>. This is recorded in the audit log.
          </p>
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" size="sm" className="cursor-pointer" disabled={verify.isPending} onClick={() => setConfirmCents(null)}>Cancel</Button>
            <Button size="sm" className="cursor-pointer" disabled={verify.isPending} onClick={handleVerify}>{verify.isPending ? "Verifying…" : "Verify t.w.v."}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={clearOpen} onOpenChange={(v) => { if (!clear.isPending) setClearOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Clear this verification?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">The t.w.v. stays as entered but counts as unverified, so this Offer can no longer be approved until it is verified again. Gifts already sold keep what they were issued with.</p>
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" size="sm" className="cursor-pointer" disabled={clear.isPending} onClick={() => setClearOpen(false)}>Cancel</Button>
            <Button variant="destructive" size="sm" className="cursor-pointer" disabled={clear.isPending} onClick={handleClear}>{clear.isPending ? "Clearing…" : "Clear verification"}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
