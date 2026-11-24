"use client";

import { X, Copy, Check, Mail, Loader2 } from "lucide-react";
import { useState } from "react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { usePartner, useSendPartnerDashboardEmail, useUpdatePartnerLocale } from "@/hooks/usePartners";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { formatDate } from "@/utils";

const PASS_TYPE_LABEL = {
  "3days": "3 Days",
  "3weeks": "3 Weeks",
  "3months": "3 Months",
  "1year": "1 Year",
};

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button
      onClick={copy}
      className="ml-1.5 cursor-pointer text-muted-fg hover:text-charcoal transition-colors"
      title="Copy"
    >
      {copied ? (
        <Check size={12} className="text-success" />
      ) : (
        <Copy size={12} />
      )}
    </button>
  );
}

function Row({ label, value, children }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <span className="shrink-0 text-xs text-muted-fg">{label}</span>
      <span className="flex items-center text-xs text-right font-medium text-charcoal break-all">
        {children ?? value ?? "—"}
      </span>
    </div>
  );
}

// Client doc "LG - Review" point 4 — Admin can now view AND change a
// business's primary language (partners.locale, migration 160) — this was
// entirely absent from the Partners view before (confirmed by
// investigation: zero locale references anywhere in this file or the
// Partners list). Writes the same real column the business dashboard's own
// BusinessLocalizationProvider and Settings page read.
function LocaleRow({ partnerId, locale }) {
  const updateLocale = useUpdatePartnerLocale(partnerId);
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <span className="shrink-0 text-xs text-muted-fg">Language</span>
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

export default function PartnerDetailSheet({ partnerId, open, onOpenChange }) {
  const isDesktop = useMediaQuery("(min-width: 640px)");
  const { data: partner, isLoading } = usePartner(partnerId);
  const sendEmail = useSendPartnerDashboardEmail();
  const [emailSent, setEmailSent] = useState(false);

  const handleSendEmail = () => {
    sendEmail.mutate(partnerId, {
      onSuccess: () => {
        setEmailSent(true);
        setTimeout(() => setEmailSent(false), 3000);
      },
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isDesktop ? "right" : "bottom"}
        className={
          isDesktop
            ? "w-full sm:max-w-md flex flex-col overflow-hidden px-0 pt-0"
            : "flex flex-col overflow-hidden px-0 pt-0 max-h-[85dvh] rounded-t-xl"
        }
        showCloseButton={false}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-popover px-6 py-4">
          <SheetTitle>Partner detail</SheetTitle>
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
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="flex justify-between py-2.5 border-b border-border"
                >
                  <div className="h-3 w-20 animate-pulse rounded bg-surface-muted" />
                  <div className="h-3 w-28 animate-pulse rounded bg-surface-muted" />
                </div>
              ))}
            </div>
          ) : partner ? (
            <div className="mt-4 space-y-6">
              {/* Status badge */}
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${
                  partner.active
                    ? "bg-success/10 text-success border-success/20"
                    : "bg-muted text-muted-fg border-border"
                }`}
              >
                {partner.active ? "Active" : "Inactive"}
              </span>

              {/* Profile */}
              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">
                  Profile
                </p>
                <Row label="Name" value={partner.name} />
                <Row label="Email" value={partner.email} />
                <LocaleRow partnerId={partnerId} locale={partner.locale} />
                <Row label="Joined" value={formatDate(partner.created_at)} />
                <Row label="Referrals" value={partner.total_referrals} />
              </div>

              {/* Referral */}
              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">
                  Referral
                </p>
                <Row label="Code">
                  <span className="font-mono">{partner.referral_code}</span>
                  <CopyButton text={partner.referral_code} />
                </Row>
              </div>

              {/* Send dashboard email */}
              <button
                onClick={handleSendEmail}
                disabled={sendEmail.isPending || emailSent}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-60 transition-colors cursor-pointer"
              >
                {sendEmail.isPending ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Mail size={14} />
                )}
                {emailSent ? "Email sent!" : "Resend Email"}
              </button>

              {/* Referral history */}
              {partner.referral_history?.length > 0 && (
                <div>
                  <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
                    Referral history ({partner.referral_history.length})
                  </p>
                  <div className="space-y-2">
                    {partner.referral_history.map((r, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-border p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-charcoal">
                            {PASS_TYPE_LABEL[r.pass_type] ?? r.pass_type}
                          </span>
                          <span className="text-xs text-muted-fg">
                            {formatDate(r.created_at)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {partner.referral_history?.length === 0 && (
                <p className="text-sm text-muted-fg">No referrals yet.</p>
              )}
            </div>
          ) : (
            <p className="mt-6 text-sm text-muted-fg">Partner not found.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
