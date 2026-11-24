"use client";

import { useState } from "react";
import { X, Copy, Check } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { usePass, useResendPassEmail } from "@/hooks/usePasses";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import ResendEmailForm from "@/components/forms/ResendEmailForm";
import { formatDate } from "@/utils";

const PASS_TYPE_LABEL = {
  "3days":   "3 Days",
  "3weeks":  "3 Weeks",
  "3months": "3 Months",
  "1year":   "1 Year",
};

const STATUS_STYLE = {
  Active:  "bg-success/10 text-success border-success/20",
  Expired: "bg-muted text-muted-fg border-border",
  Invalid: "bg-destructive/10 text-destructive border-destructive/20",
};

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");

function ReferralSource({ source }) {
  if (!source) return <span>Direct</span>;
  if (source.type === "partner") {
    return <span>Partner · {source.name ?? "—"}</span>;
  }
  return (
    <span>
      Customer · {source.name ?? "—"}
      {source.pass_id ? <span className="text-muted-fg"> ({source.pass_id})</span> : null}
    </span>
  );
}

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button onClick={copy} className="ml-1.5 cursor-pointer text-muted-fg hover:text-charcoal transition-colors" title="Copy">
      {copied ? <Check size={12} className="text-success" /> : <Copy size={12} />}
    </button>
  );
}

function Row({ label, value, copyable }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <span className="text-xs text-muted-fg">{label}</span>
      <span className="flex items-center text-xs text-right font-medium text-charcoal break-all">
        {value ?? "—"}
        {copyable && value && <CopyButton text={String(value)} />}
      </span>
    </div>
  );
}

export default function PassDetailSheet({ passId, open, onOpenChange }) {
  const { data: pass, isLoading } = usePass(passId);
  const resendEmail = useResendPassEmail();
  const [resendError, setResendError] = useState("");
  const [resendSuccess, setResendSuccess] = useState(false);
  const isDesktop = useMediaQuery("(min-width: 640px)");

  const handleResend = async ({ email }) => {
    setResendError("");
    setResendSuccess(false);
    try {
      await resendEmail.mutateAsync({ id: passId, email });
      setResendSuccess(true);
    } catch (err) {
      setResendError(err.data?.error ?? err.message ?? "Failed to send email.");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isDesktop ? "right" : "bottom"}
        className={isDesktop
          ? "w-full sm:max-w-md flex flex-col overflow-hidden px-0 pt-0"
          : "flex flex-col overflow-hidden px-0 pt-0 max-h-[85dvh] rounded-t-xl"}
        showCloseButton={false}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-popover px-6 py-4">
          <SheetTitle>Pass detail</SheetTitle>
          <button
            onClick={() => onOpenChange(false)}
            className="rounded-md p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 pb-8">

        {isLoading ? (
          <div className="mt-6 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex justify-between py-2.5 border-b border-border">
                <div className="h-3 w-20 animate-pulse rounded bg-surface-muted" />
                <div className="h-3 w-28 animate-pulse rounded bg-surface-muted" />
              </div>
            ))}
          </div>
        ) : pass ? (
          <div className="mt-4 space-y-6">
            {/* Status badge */}
            <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[pass.status] ?? STATUS_STYLE.Invalid}`}>
              {pass.status}
            </span>

            {/* Details */}
            <div>
              <Row label="Customer"      value={pass.customer_name} />
              <Row label="Email"         value={pass.customer_email} copyable />
              <Row label="Pass ID"       value={pass.pass_id} copyable />
              <Row label="Type"          value={PASS_TYPE_LABEL[pass.pass_type] ?? pass.pass_type} />
              <Row
                label="Purchase amount"
                value={pass.purchase_amount_cents != null
                  ? (pass.purchase?.discount_cents
                      ? `${euros(pass.purchase_amount_cents)} (−${euros(pass.purchase.discount_cents)})`
                      : euros(pass.purchase_amount_cents))
                  : "—"}
              />
              <Row label="Purchased"      value={pass.purchase?.paid_at ? formatDate(pass.purchase.paid_at) : formatDate(pass.created_at)} />
              <Row label="Referral source" value={<ReferralSource source={pass.referral_source} />} />
              <Row label="Activated"     value={formatDate(pass.activation_date)} />
              <Row label="Expires"       value={formatDate(pass.expiration_date)} />
              <Row label="Scan count"    value={pass.scan_count} />
              <Row label="Last scanned"  value={pass.last_scanned_at ? formatDate(pass.last_scanned_at) : "Never"} />
              <Row label="Referrals"     value={pass.total_referrals} />
              <Row label="Credit earned" value={pass.total_credit_cents != null ? `€${(pass.total_credit_cents / 100).toFixed(2)}` : "—"} />
              <Row label="Created"       value={formatDate(pass.created_at)} />
            </div>

            {/* Resend email */}
            <div className="rounded-lg border border-border p-4">
              <p className="mb-3 text-sm font-medium text-charcoal">Resend confirmation email</p>
              <ResendEmailForm
                defaultEmail={pass.customer_email ?? ""}
                onSubmit={handleResend}
                isSubmitting={resendEmail.isPending}
                error={resendError}
                success={resendSuccess}
              />
            </div>
          </div>
        ) : (
          <p className="mt-6 text-sm text-muted-fg">Pass not found.</p>
        )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
