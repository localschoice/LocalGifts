"use client";

import Link from "next/link";
import { TriangleAlert, ArrowRight } from "lucide-react";

const COPY = {
  missing: {
    title: "Complete your payout details",
    description: "Add your bank account and agree to the payout terms so LC Admin can pay you.",
    cta: "Complete now",
  },
  pending_review: {
    title: "Payout details awaiting verification",
    description: "Your bank details are submitted — LC Admin will verify them before your next payout.",
    cta: "Edit details",
  },
};

// Owner-only (only the Owner can submit/edit payout details, see Settings
// page), and only while there's actually something incomplete —
// verified vendors see nothing here. "Pending" covers both a vendor who
// hasn't submitted details yet (missing) and one still awaiting Admin
// verification (pending_review); copy/CTA differ per state.
export default function PayoutContractBanner({ verificationStatus, isOwner }) {
  if (!isOwner || verificationStatus === "verified") return null;

  const copy = COPY[verificationStatus] ?? COPY.missing;

  return (
    <Link
      href="/business/settings"
      className="flex items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 transition-colors hover:bg-warning/15"
    >
      <div className="flex items-start gap-3">
        <TriangleAlert size={18} className="mt-0.5 shrink-0 text-warning" />
        <div>
          <p className="text-sm font-medium text-charcoal">{copy.title}</p>
          <p className="text-xs text-muted-fg">{copy.description}</p>
        </div>
      </div>
      <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-warning">
        {copy.cta} <ArrowRight size={12} />
      </span>
    </Link>
  );
}
