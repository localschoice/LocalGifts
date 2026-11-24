"use client";

import { useState } from "react";
import { X, Copy, Check, ChevronDown, Loader2 } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { useCustomer, useUpdateCustomerLocale } from "@/hooks/useCustomers";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { formatDate } from "@/utils";

const REWARD_STATUS_STYLE = {
  Pending:  "bg-gold/10 text-gold border-gold/20",
  Approved: "bg-success/10 text-success border-success/20",
  Paid:     "bg-success/10 text-success border-success/20",
  Invalid:  "bg-destructive/10 text-destructive border-destructive/20",
};

const PASS_STATUS_STYLE = {
  Active:  "bg-success/10 text-success border-success/20",
  Expired: "bg-muted text-muted-fg border-border",
  Invalid: "bg-destructive/10 text-destructive border-destructive/20",
};

const PASS_TYPE_LABEL = {
  "3days":   "3 Days",
  "3weeks":  "3 Weeks",
  "3months": "3 Months",
  "1year":   "1 Year",
};

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");
const typeLabel = (t) => PASS_TYPE_LABEL[t] ?? t ?? "—";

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

function ReferredBy({ source }) {
  if (!source) return <span>Direct (no referral)</span>;
  if (source.type === "partner") return <span>Partner · {source.name ?? "—"}</span>;
  return (
    <span>
      Customer · {source.name ?? "—"}
      {source.pass_id ? <span className="text-muted-fg"> ({source.pass_id})</span> : null}
    </span>
  );
}

function StatusBadge({ status, styleMap }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${styleMap[status] ?? "bg-muted text-muted-fg border-border"}`}>
      {status}
    </span>
  );
}

// Client doc "LG - Review" point 4 ("Main language must control the
// complete account experience") — this was a plain read-only `<Row>`
// before ("Admin must be able to view/change it" was only half-built).
// Reuses `useUpdateCustomerLocale` (PATCH /api/admin/customers/:id/locale,
// writes the same real `profiles.locale` column the customer's own
// Settings screen and every account-aware email already read).
function LocaleRow({ customerId, locale }) {
  const updateLocale = useUpdateCustomerLocale(customerId);
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <span className="text-xs text-muted-fg">Locale</span>
      <div className="flex items-center gap-2">
        {updateLocale.isPending && <Loader2 size={12} className="animate-spin text-muted-fg" />}
        <Select value={locale ?? "en"} onValueChange={(v) => updateLocale.mutate(v)} disabled={updateLocale.isPending}>
          <SelectTrigger className="h-7 w-24 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="en">EN</SelectItem>
            <SelectItem value="nl">NL</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

function SectionTitle({ children }) {
  return <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">{children}</p>;
}

/** Collapsible list section — closed by default to keep the sheet short. */
function Collapsible({ title, count, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-lg border border-border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left"
      >
        <span className="text-xs font-medium uppercase tracking-wider text-muted-fg">
          {title}{count != null ? ` (${count})` : ""}
        </span>
        <ChevronDown size={14} className={`text-muted-fg transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="space-y-2 border-t border-border p-3">{children}</div>}
    </div>
  );
}

export default function CustomerDetailSheet({ customerId, open, onOpenChange }) {
  const { data: customer, isLoading } = useCustomer(customerId);
  const isDesktop = useMediaQuery("(min-width: 640px)");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isDesktop ? "right" : "bottom"}
        className={isDesktop
          ? "w-full sm:max-w-md flex flex-col overflow-hidden px-0 pt-0"
          : "flex flex-col overflow-hidden px-0 pt-0 max-h-[85dvh] rounded-t-xl"}
        showCloseButton={false}
      >
        {/* Sticky header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-popover px-6 py-4">
          <SheetTitle>Customer detail</SheetTitle>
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
          ) : customer ? (
            <div className="mt-4 space-y-6">
              {/* Profile */}
              <div>
                <SectionTitle>Profile</SectionTitle>
                <Row label="Name"   value={customer.name} />
                <Row label="Email"  value={customer.email} copyable />
                <LocaleRow customerId={customerId} locale={customer.locale} />
                <Row label="Joined" value={formatDate(customer.created_at)} />
              </div>

              {/* Active pass */}
              <div>
                <SectionTitle>Active pass</SectionTitle>
                {customer.active_pass ? (
                  <div className="rounded-lg border border-border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-charcoal">{typeLabel(customer.active_pass.pass_type)}</span>
                      <StatusBadge status={customer.active_pass.status} styleMap={PASS_STATUS_STYLE} />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-muted-fg">
                      <span>Expires</span>
                      <span className="font-medium text-charcoal">{formatDate(customer.active_pass.expiration_date)}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-muted-fg">
                      <span>Pass ID</span>
                      <span className="flex items-center font-medium text-charcoal">
                        {customer.active_pass.pass_id}
                        <CopyButton text={customer.active_pass.pass_id} />
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-fg">No active pass.</p>
                )}
              </div>

              {/* Referral identity + totals */}
              <div>
                <SectionTitle>Referrals</SectionTitle>
                <Row label="Referral code" value={customer.referral_code} copyable />
                <Row label="Referred by" value={<ReferredBy source={customer.referred_by} />} />
                <Row label="Total referrals" value={customer.total_referrals} />
                <Row
                  label="Total credit"
                  value={customer.total_credit_cents != null ? euros(customer.total_credit_cents) : "—"}
                />
              </div>

              {/* History sections — collapsed by default to keep the sheet short */}
              {customer.pass_history?.length > 0 && (
                <Collapsible title="Pass history" count={customer.pass_history.length}>
                  {customer.pass_history.map((p) => (
                    <div key={p.id} className="rounded-lg border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-charcoal">{typeLabel(p.pass_type)}</span>
                        <StatusBadge status={p.status} styleMap={PASS_STATUS_STYLE} />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs text-muted-fg">
                        <span>{formatDate(p.activation_date)} → {formatDate(p.expiration_date)}</span>
                        <span className="font-mono">{p.pass_id}</span>
                      </div>
                    </div>
                  ))}
                </Collapsible>
              )}

              {customer.purchase_history?.length > 0 && (
                <Collapsible title="Purchase history" count={customer.purchase_history.length}>
                  {customer.purchase_history.map((p, i) => (
                    <div key={i} className="rounded-lg border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-charcoal">{typeLabel(p.pass_type)}</span>
                        <span className="text-sm font-medium text-charcoal">{euros(p.amount_cents)}</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs text-muted-fg">
                        <span>{formatDate(p.paid_at)}</span>
                        {p.status && <span className="capitalize">{p.status}</span>}
                      </div>
                    </div>
                  ))}
                </Collapsible>
              )}

              {customer.referral_history?.length > 0 && (
                <Collapsible title="Referral history" count={customer.referral_history.length}>
                  {customer.referral_history.map((r, i) => (
                    <div key={i} className="rounded-lg border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-charcoal">{typeLabel(r.pass_type)}</span>
                        <StatusBadge status={r.status} styleMap={REWARD_STATUS_STYLE} />
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <span className="text-xs text-muted-fg">{formatDate(r.created_at)}</span>
                        <span className="text-xs font-medium text-charcoal">€{r.reward_amount?.toFixed(2)}</span>
                      </div>
                    </div>
                  ))}
                </Collapsible>
              )}
            </div>
          ) : (
            <p className="mt-6 text-sm text-muted-fg">Customer not found.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
