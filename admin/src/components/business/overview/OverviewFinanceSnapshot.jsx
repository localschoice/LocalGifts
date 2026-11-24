"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { formatCurrency } from "@/utils";

// No payout-schedule system exists yet (see BACKEND — orders has no payout
// batch/date concept), so this only shows what's real: net sales for the
// current week from the same Finance aggregate the Finance & Payouts page
// uses. No fabricated "next payout" date.
export default function OverviewFinanceSnapshot({ netSalesWeekCents, isLoading }) {
  return (
    <div className="rounded-lg border border-gold/30 bg-gold/5 p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-charcoal">Finance snapshot</h2>
        <Link href="/business/finance" className="flex items-center gap-1 text-xs font-medium text-gold hover:text-gold-hover">
          Finance <ArrowRight size={12} />
        </Link>
      </div>

      {isLoading ? (
        <div className="mt-3 h-9 w-32 animate-pulse rounded bg-surface-muted" />
      ) : (
        <p className="mt-2 text-3xl font-semibold text-gold">{formatCurrency(netSalesWeekCents ?? 0)}</p>
      )}
      <p className="text-xs text-muted-fg">Net sales this week</p>
    </div>
  );
}
