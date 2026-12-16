"use client";

/**
 * Selected Partners (client brief 15 Dec 2026, V3 page 2): the "Partner offer" choice in the Admin review. Standard is
 * preselected and never replaced automatically; 3 / 6 / 9 free months are only for personally selected businesses. The
 * amounts come from the backend (`GET /api/admin/selected-partners/offers`), the single place prices are calculated.
 */
import { useOfferOptions } from "@/hooks/useSelectedPartners";

export const eur = (cents) => `€${(cents / 100).toFixed(2)}`;

export function offerLabel(freeMonths) {
  return Number(freeMonths) > 0 ? `Selected · ${freeMonths} months free` : "Standard";
}

/** "€49.50 / year excl. VAT · €59.90 incl. VAT" for the chosen offer (Standard: the existing €99 / year). */
export function OfferAmount({ freeMonths }) {
  const { data } = useOfferOptions();
  const o = (data?.offers ?? []).find((x) => x.free_months === Number(freeMonths));
  if (!o) return null;
  if (!o.selected_partner) return <span data-testid="offer-amount">{eur(o.annual_fee_cents)} / year</span>;
  return <span data-testid="offer-amount">{eur(o.annual_fee_cents)} / year excl. VAT · {eur(o.total_cents)} incl. VAT</span>;
}

export function PartnerOfferPicker({ value, onChange, reason, onReasonChange, disabled = false, name = "partner-offer" }) {
  const { data, isLoading, isError } = useOfferOptions();
  const offers = data?.offers ?? [];
  const chosen = offers.find((o) => o.free_months === value) ?? null;

  return (
    <div className="space-y-3" data-testid="partner-offer-picker">
      <div>
        <p className="text-sm font-semibold text-charcoal">Partner offer</p>
        <p className="text-xs text-muted-fg">Choose one annual fee before approval. Selected offers are only for personally selected businesses.</p>
      </div>
      {isLoading && <p className="text-xs text-muted-fg">Loading offers…</p>}
      {isError && <p className="text-xs text-destructive">Could not load the offers. Approval stays on Standard.</p>}
      <div role="radiogroup" aria-label="Partner offer" className="space-y-1.5">
        {offers.map((o) => {
          const active = o.free_months === value;
          return (
            <label
              key={o.free_months}
              data-testid={`offer-option-${o.free_months}`}
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm transition-colors ${active ? "border-primary bg-primary/5" : "border-border bg-surface hover:bg-surface-muted"} ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <span className="flex items-center gap-2">
                <input type="radio" name={name} className="accent-[var(--color-primary)]" checked={active} disabled={disabled} onChange={() => onChange(o.free_months)} />
                <span className="font-medium text-charcoal">{offerLabel(o.free_months)}</span>
              </span>
              <span className="tabular-nums text-charcoal">{eur(o.annual_fee_cents)}</span>
            </label>
          );
        })}
      </div>
      {chosen && (
        <div className="rounded-lg border border-border bg-surface-muted px-3 py-2.5" data-testid="assigned-offer">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-fg">Assigned annual fee</p>
          <p className="text-lg font-bold text-charcoal">{eur(chosen.annual_fee_cents)} <span className="text-sm font-normal text-muted-fg">/ year excl. VAT</span></p>
          <p className="text-xs text-muted-fg">
            {chosen.free_months > 0
              ? `${chosen.benefit_percent}% benefit · 12 months access · ${eur(chosen.vat_cents)} VAT · ${eur(chosen.total_cents)} incl. VAT`
              : "12 months access · the existing €99 payment page, unchanged"}
          </p>
        </div>
      )}
      {onReasonChange && (
        <label className="block">
          <span className="text-xs font-medium text-charcoal">Internal reason <span className="font-normal text-muted-fg">(optional, not shown to the business)</span></span>
          <textarea
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            disabled={disabled}
            rows={2}
            maxLength={500}
            data-testid="offer-reason"
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-charcoal outline-none focus:border-primary"
          />
        </label>
      )}
    </div>
  );
}
