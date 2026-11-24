"use client";

import { useEffect, useMemo, useState } from "react";
import { Clock, CalendarDays, ScanLine, Activity, CheckCircle2, XCircle, Lock } from "lucide-react";
import { useAcceptClaim, useRejectClaim } from "@/hooks/useBusiness";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

// Claims expire 1 hour after creation — mirrored here only as a fallback for
// claims fetched before expires_at was attached server-side (see
// business.claims.service.js's attachClaimExpiry).
const CLAIM_EXPIRY_MS = 60 * 60 * 1000;

const PASS_TYPE_LABEL = {
  "3days": "3 Days",
  "3weeks": "3 Weeks",
  "3months": "3 Months",
  "1year": "1 Year",
};

const USAGE_LIMIT_LABEL = {
  once: "1x per member",
  per_day: "1x per member per day",
  unlimited: "Unlimited",
};

function getSecondsLeft(claim) {
  if (!claim?.created_at) return 0;
  const expiresAt = claim.expires_at
    ? new Date(claim.expires_at).getTime()
    : new Date(claim.created_at).getTime() + CLAIM_EXPIRY_MS;
  return Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
}

function formatCountdown(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function formatMinSpend(minSpend) {
  const amount = Number(minSpend);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(amount);
}

export default function ClaimDetailSheet({ claimId, claims, open, onOpenChange }) {
  const claim = useMemo(() => claims.find((c) => c.id === claimId) ?? null, [claims, claimId]);
  const acceptClaim = useAcceptClaim();
  const rejectClaim = useRejectClaim();
  // Right-side panel on desktop; on mobile it slides up from the bottom and
  // caps at 80% of the viewport height so it never covers the whole screen.
  const isDesktop = useMediaQuery("(min-width: 640px)");

  const [tableNumber, setTableNumber] = useState("");
  const [error, setError] = useState("");
  const [resolving, setResolving] = useState(null); // "accept" | "reject"

  const isPending = claim?.status === "pending";

  const [secondsLeft, setSecondsLeft] = useState(() => getSecondsLeft(claim));
  useEffect(() => {
    if (!isPending) return;
    setSecondsLeft(getSecondsLeft(claim));
    const id = setInterval(() => setSecondsLeft(getSecondsLeft(claim)), 1000);
    return () => clearInterval(id);
  }, [isPending, claim?.created_at, claim?.expires_at, claimId]);

  // Reset the form whenever a different claim is opened.
  useEffect(() => {
    if (open) {
      setTableNumber("");
      setError("");
    }
  }, [open, claimId]);

  const isExpired = isPending && secondsLeft === 0;

  const run = async (action) => {
    if (!claim || isExpired) return;
    setError("");
    setResolving(action);
    try {
      const payload = { claimId: claim.id, tableNumber: tableNumber.trim() };
      if (action === "accept") await acceptClaim.mutateAsync(payload);
      else await rejectClaim.mutateAsync(payload);
    } catch (err) {
      if (err.status === 409) {
        setError("This claim was already resolved — refreshing.");
      } else {
        setError(err.message ?? "Something went wrong. Please try again.");
      }
    } finally {
      setResolving(null);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isDesktop ? "right" : "bottom"}
        className={
          isDesktop
            ? "flex w-full flex-col overflow-hidden p-0 sm:max-w-lg"
            : "flex max-h-[80dvh] flex-col overflow-hidden rounded-t-2xl p-0"
        }
      >
        {claim && (
          <>
            {/* Sticky header */}
            <SheetHeader className="sticky top-0 z-10 shrink-0 border-b border-border bg-popover">
              <SheetTitle>{isPending ? "Pending Benefit Claim" : "Benefit Claim"}</SheetTitle>
              <SheetDescription>
                Claim #{String(claim.id).slice(0, 8)}
                {isPending && (
                  <span className={`ml-2 inline-flex items-center gap-1 font-medium ${secondsLeft === 0 ? "text-destructive" : "text-gold"}`}>
                    <Clock size={12} />
                    {secondsLeft === 0 ? "Expired" : `Expires in ${formatCountdown(secondsLeft)}`}
                  </span>
                )}
              </SheetDescription>
            </SheetHeader>

            {/* Scrollable body — only this area scrolls, header and footer stay put */}
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
              {error && (
                <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{error}</p>
              )}

              {/* Member */}
              <div className="rounded-lg border border-border bg-surface-muted p-4">
                <p className="text-xs font-medium tracking-wide text-muted-fg uppercase">Member</p>
                <div className="mt-2 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-charcoal">{claim.customer_name ?? "—"}</p>
                    <span className="mt-1 inline-flex items-center gap-1 text-xs text-success">
                      <CheckCircle2 size={12} /> Pass active
                    </span>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-charcoal">
                      {PASS_TYPE_LABEL[claim.pass_type] ?? claim.pass_type} pass
                    </p>
                    <p className="text-xs text-muted-fg">
                      {claim.pass_valid_until ? `Valid until ${formatDate(claim.pass_valid_until)}` : "Valid pass"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Benefit */}
              <div className="rounded-lg border border-border bg-surface-muted p-4">
                <p className="text-xs font-medium tracking-wide text-muted-fg uppercase">Benefit</p>
                <p className="mt-1 text-sm font-semibold text-charcoal">{claim.deal_title}</p>
                <span className="mt-1.5 inline-flex w-fit items-center rounded-full border border-gold/30 bg-gold/10 px-2 py-0.5 text-xs font-medium text-gold">
                  {claim.deal_type || "Instant Benefit"}
                </span>
                <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-muted-fg">Valid</p>
                    <p className="text-charcoal">{claim.deal_valid_when || "Every day"}</p>
                  </div>
                  <div>
                    <p className="text-muted-fg">Min. spend</p>
                    <p className="text-charcoal">{formatMinSpend(claim.deal_min_spend) || "None"}</p>
                  </div>
                  <div>
                    <p className="text-muted-fg">Usage limit</p>
                    <p className="text-charcoal">{USAGE_LIMIT_LABEL[claim.deal_usage_limit_type] || "1x per member per visit"}</p>
                  </div>
                  <div>
                    <p className="text-muted-fg">Terms</p>
                    <p className="text-charcoal">{claim.deal_terms || "Not combinable with other offers"}</p>
                  </div>
                </div>
              </div>

              {/* Claim details */}
              <div className="rounded-lg border border-border bg-surface-muted p-4">
                <p className="text-xs font-medium tracking-wide text-muted-fg uppercase">Claim details</p>
                <div className="mt-2 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-muted-fg"><CalendarDays size={12} /> Date</span>
                    <span className="text-charcoal">{formatDate(claim.created_at)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-muted-fg"><Clock size={12} /> Time</span>
                    <span className="text-charcoal">{formatTime(claim.created_at)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-muted-fg"><ScanLine size={12} /> Action</span>
                    <span className="text-charcoal">Scan</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-muted-fg"><Activity size={12} /> Status</span>
                    <span className="capitalize text-charcoal">{claim.status}</span>
                  </div>
                </div>
              </div>

              {/* Table number (optional, sent with accept/reject) */}
              {isPending && (
                <div>
                  <label htmlFor="claim-table-number" className="text-xs font-medium text-muted-fg">
                    Table number (optional)
                  </label>
                  <Input
                    id="claim-table-number"
                    value={tableNumber}
                    onChange={(e) => setTableNumber(e.target.value)}
                    placeholder="E.g. 12"
                    className="mt-1.5"
                  />
                </div>
              )}
            </div>

            {/* Sticky footer — Accept/Decline stay reachable without scrolling */}
            <div className="sticky bottom-0 z-10 shrink-0 border-t border-border bg-popover px-6 py-4">
              {isPending ? (
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 text-xs text-muted-fg">
                    <Lock size={12} />
                    {isExpired
                      ? "This claim has expired and can no longer be actioned."
                      : "Always check the pass and the member's identity."}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="destructive"
                      disabled={!!resolving || isExpired}
                      onClick={() => run("reject")}
                      className="flex-1 cursor-pointer"
                    >
                      <XCircle size={14} /> {resolving === "reject" ? "Declining…" : "Decline"}
                    </Button>
                    <Button
                      disabled={!!resolving || isExpired}
                      onClick={() => run("accept")}
                      className="flex-1 cursor-pointer bg-gold text-black hover:bg-gold-hover"
                    >
                      <CheckCircle2 size={14} /> {resolving === "accept" ? "Accepting…" : "Accept"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${
                    claim.status === "accepted"
                      ? "border-success/30 bg-success/10 text-success"
                      : "border-destructive/30 bg-destructive/10 text-destructive"
                  }`}
                >
                  {claim.status === "accepted" ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                  {claim.status === "accepted"
                    ? "This claim has been accepted."
                    : claim.status === "expired"
                      ? "This claim expired before it was actioned."
                      : "This claim has been declined."}
                </div>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
