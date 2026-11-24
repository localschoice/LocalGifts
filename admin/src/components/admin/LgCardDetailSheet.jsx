"use client";

/**
 * Review-doc item 6 ("LG Card") — admin ledger view: "original value,
 * current balance, total redeemed, outstanding balance and full
 * redemption history" (the doc's own exact wording). Mirrors
 * LgInstanceDetailSheet.jsx's Sheet/Row pattern.
 */
import { X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useLgCard } from "@/hooks/useLgCard";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { formatDate } from "@/utils";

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

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");

function Row({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <span className="text-xs text-muted-fg">{label}</span>
      <span className="text-xs text-right font-medium text-charcoal break-all">{value ?? "—"}</span>
    </div>
  );
}

export default function LgCardDetailSheet({ cardId, open, onOpenChange }) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const { data: card, isLoading } = useLgCard(cardId);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={isDesktop ? "right" : "bottom"} className="w-full sm:max-w-md overflow-y-auto">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <SheetTitle className="text-sm font-semibold">LG Card</SheetTitle>
          <button onClick={() => onOpenChange(false)} className="cursor-pointer text-muted-fg hover:text-charcoal">
            <X size={16} />
          </button>
        </div>

        {isLoading || !card ? (
          <div className="p-4 text-sm text-muted-fg">Loading…</div>
        ) : (
          <div className="space-y-5 p-4">
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[card.status] ?? ""}`}>
                {card.status}
              </span>
              {card.is_gift && <span className="text-[11px] text-muted-fg">Gift</span>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-border p-3 text-center">
                <p className="text-[11px] text-muted-fg">Original value</p>
                <p className="mt-0.5 text-base font-bold text-charcoal">{euros(card.value_cents)}</p>
              </div>
              <div className="rounded-lg border border-border p-3 text-center">
                <p className="text-[11px] text-muted-fg">Current balance</p>
                <p className="mt-0.5 text-base font-bold text-charcoal">{euros(card.balance_cents)}</p>
              </div>
              <div className="rounded-lg border border-border p-3 text-center">
                <p className="text-[11px] text-muted-fg">Total redeemed</p>
                <p className="mt-0.5 text-base font-bold text-charcoal">{euros(card.total_redeemed_cents)}</p>
              </div>
              <div className="rounded-lg border border-border p-3 text-center">
                <p className="text-[11px] text-muted-fg">Outstanding</p>
                <p className="mt-0.5 text-base font-bold text-charcoal">{euros(card.outstanding_cents)}</p>
              </div>
            </div>

            <div>
              <h3 className="mb-1 text-xs font-semibold text-charcoal">Details</h3>
              <Row label="Public ID" value={card.gift_id_public} />
              <Row label="Price paid" value={euros(card.price_paid_cents)} />
              <Row label="Buyer" value={card.buyer_name ?? card.buyer_email} />
              {card.is_gift && <Row label="Recipient" value={card.recipient_name ?? card.recipient_email} />}
              <Row label="Created" value={formatDate(card.created_at)} />
              <Row label="Delivered" value={formatDate(card.delivered_at)} />
            </div>

            <div>
              <h3 className="mb-1 text-xs font-semibold text-charcoal">Redemption history</h3>
              {!card.redemptions?.length ? (
                <p className="text-xs text-muted-fg">No redemptions yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {card.redemptions.map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs">
                      <div>
                        <p className="font-medium text-charcoal">{r.location?.name ?? "—"}</p>
                        <p className="text-muted-fg">{formatDate(r.redeemed_at)} · {r.result}{r.reject_reason ? ` (${r.reject_reason})` : ""}</p>
                      </div>
                      <span className="font-semibold text-charcoal">{r.result === "success" ? `-${euros(r.amount_cents)}` : "—"}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
