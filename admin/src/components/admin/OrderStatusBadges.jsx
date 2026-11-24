"use client";

import { cn } from "@/lib/utils";

/**
 * Admin Orders (client review 2023-10-26): payment status and redemption
 * status are two independent axes and are always shown as two separate,
 * labelled badges - never merged into one "status". Values come from the
 * backend (`payment_status` / `redemption_status`, services/lg.orderStatus.js).
 */
export const PAYMENT_STATUS = {
  paid: { label: "Paid", style: "bg-success/10 text-success border-success/20" },
  partially_refunded: { label: "Partially refunded", style: "bg-gold/10 text-gold border-gold/30" },
  refunded: { label: "Refunded", style: "bg-destructive/10 text-destructive border-destructive/20" },
  pending: { label: "Payment pending", style: "bg-muted text-muted-fg border-border" },
  failed: { label: "Payment failed", style: "bg-destructive/10 text-destructive border-destructive/20" },
  cancelled: { label: "Cancelled", style: "bg-muted text-muted-fg border-border" },
  expired: { label: "Payment expired", style: "bg-muted text-muted-fg border-border" },
};

export const REDEMPTION_STATUS = {
  not_redeemed: { label: "Not redeemed", style: "bg-muted text-muted-fg border-border" },
  partially_redeemed: { label: "Partially redeemed", style: "bg-gold/10 text-gold border-gold/30" },
  fully_redeemed: { label: "Fully redeemed", style: "bg-success/10 text-success border-success/20" },
  expired: { label: "Expired", style: "bg-muted text-muted-fg border-border" },
};

const pill = "inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium";

export function PaymentBadge({ status, className }) {
  const s = PAYMENT_STATUS[status] ?? { label: status ?? "—", style: "bg-muted text-muted-fg border-border" };
  return <span data-testid="payment-status" className={cn(pill, s.style, className)}>{s.label}</span>;
}

export function RedemptionBadge({ status, className }) {
  const s = REDEMPTION_STATUS[status] ?? { label: status ?? "—", style: "bg-muted text-muted-fg border-border" };
  return <span data-testid="redemption-status" className={cn(pill, s.style, className)}>{s.label}</span>;
}
