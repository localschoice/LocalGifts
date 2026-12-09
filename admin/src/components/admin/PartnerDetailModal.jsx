"use client";

import { useState } from "react";
import { X, Copy, Check, Mail, Loader2, ExternalLink, QrCode, KeyRound } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Bar, Doughnut } from "react-chartjs-2";
import {
  Chart,
  BarElement,
  CategoryScale,
  LinearScale,
  ArcElement,
  Tooltip,
  Legend,
} from "chart.js";
import {
  usePartner,
  useSendPartnerDashboardEmail,
  useResendPartnerInvite,
  useUpdatePartnerLocale,
} from "@/hooks/usePartners";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { ArrowRight } from "lucide-react";
import { usePathname } from "next/navigation";
import { ONBOARDING_STATUS_STYLE, ONBOARDING_STATUS_LABEL } from "@/lib/onboardingStatus";
import { getAdminBasePath } from "@/lib/adminPortal";
import { formatDate } from "@/utils";
import { PartnerMollieSection } from "./MollieConnectionStatus";

Chart.register(BarElement, CategoryScale, LinearScale, ArcElement, Tooltip, Legend);

const PASS_LABELS = {
  "3days": "3 Days",
  "3weeks": "3 Weeks",
  "3months": "3 Months",
  "1year": "1 Year",
};

const STATUS_COLORS = {
  Pending: "#F59E0B",
  Approved: "#3B82F6",
  Paid: "#10B981",
  Invalid: "#9CA3AF",
};

const STATUS_BG = {
  Pending: "bg-amber-50 text-amber-700 border-amber-200",
  Approved: "bg-blue-50 text-blue-700 border-blue-200",
  Paid: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Invalid: "bg-gray-100 text-gray-500 border-gray-200",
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
      className="cursor-pointer text-muted-fg hover:text-charcoal transition-colors"
      title="Copy"
    >
      {copied ? (
        <Check size={13} className="text-success" />
      ) : (
        <Copy size={13} />
      )}
    </button>
  );
}

function StatCard({ label, value, sub }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <p className="text-xs text-muted-fg mb-1">{label}</p>
      <p className="text-xl font-semibold text-charcoal">{value ?? "—"}</p>
      {sub && <p className="text-xs text-muted-fg mt-0.5">{sub}</p>}
    </div>
  );
}

function EarningsByPassTypeChart({ data }) {
  const passTypes = ["3days", "3weeks", "3months", "1year"];
  const chartData = {
    labels: passTypes.map((t) => PASS_LABELS[t]),
    datasets: [
      {
        label: "Earnings (€)",
        data: passTypes.map((t) => data[t] ?? 0),
        backgroundColor: ["#D4AF37CC", "#D4AF37AA", "#D4AF3788", "#D4AF3766"],
        borderColor: "#D4AF37",
        borderWidth: 1,
        borderRadius: 4,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (ctx) => `€${ctx.parsed.y.toFixed(2)}`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: "#6B7280", font: { size: 11 } },
      },
      y: {
        grid: { color: "#F3F4F6" },
        ticks: {
          color: "#6B7280",
          font: { size: 11 },
          callback: (v) => `€${v}`,
        },
        beginAtZero: true,
      },
    },
  };

  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-fg mb-3">
        Earnings by Pass Type
      </p>
      <div className="h-36">
        <Bar data={chartData} options={options} />
      </div>
    </div>
  );
}

function RewardsByStatusChart({ data }) {
  const statuses = ["Pending", "Approved", "Paid", "Invalid"];
  const values = statuses.map((s) => data[s] ?? 0);
  const hasData = values.some((v) => v > 0);

  const chartData = {
    labels: statuses,
    datasets: [
      {
        data: hasData ? values : [1],
        backgroundColor: hasData
          ? statuses.map((s) => STATUS_COLORS[s])
          : ["#E5E7EB"],
        borderWidth: 0,
        hoverOffset: 4,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "65%",
    plugins: {
      legend: {
        position: "right",
        labels: {
          color: "#374151",
          font: { size: 11 },
          padding: 10,
          boxWidth: 10,
          boxHeight: 10,
        },
      },
      tooltip: hasData
        ? {
            callbacks: {
              label: (ctx) =>
                ` ${ctx.label}: €${ctx.parsed.toFixed(2)}`,
            },
          }
        : { enabled: false },
    },
  };

  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-fg mb-3">
        Rewards by Status
      </p>
      <div className="h-36">
        <Doughnut data={chartData} options={options} />
      </div>
    </div>
  );
}

// ─── Onboarding Admin (Track 04, TASK 4) — decision made here: REMOVED the
// old Approve/Request Changes/Reject/verification UI that used to live in
// this section (TASK 36, Phase 8 part 2) — see this file's own git history
// for the removed implementation. Reasoning, per this task's own §2c ask
// to decide and document rather than leave two silently-diverging
// implementations:
//   - TASK 4 shipped `/admin/onboarding/:partnerId` as the root contract's
//     own "one reusable Review Detail template" — it shows the revision
//     history + submitted-snapshot-vs-current-data diff (from TASK 1's
//     `partner_onboarding_reviews`) that this modal's OLD section never
//     had (it predated that schema entirely).
//   - Keeping a second, older action surface here — reachable from a
//     genuinely different, faster path (browsing Partners directly) — would
//     mean two places staff could approve/reject the SAME application, one
//     showing strictly less context than the other. No real reason surfaced
//     for staff to need the old, poorer surface once the better one exists
//     one click away.
// This section now shows a compact, READ-ONLY summary (status + submitted
// date + any note) and a link to the canonical page — a quick glance from
// the general Partners flow, with every actual decision routed through the
// one real Review Detail template.
function OnboardingReviewSection({ partner }) {
  const adminBase = getAdminBasePath(usePathname());
  return (
    <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-fg">Onboarding review</p>
        <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${ONBOARDING_STATUS_STYLE[partner.onboarding_status] ?? "bg-muted text-muted-fg border-border"}`}>
          {ONBOARDING_STATUS_LABEL[partner.onboarding_status] ?? partner.onboarding_status}
        </span>
      </div>

      {partner.submitted_at && (
        <p className="text-xs text-muted-fg">Submitted {formatDate(partner.submitted_at)}</p>
      )}

      {partner.changes_requested_note && (
        <div className="rounded-lg border border-border bg-surface-muted p-3 text-xs text-charcoal whitespace-pre-wrap">
          <p className="mb-1 font-medium uppercase tracking-wider text-muted-fg text-[10px]">
            {partner.onboarding_status === "rejected" ? "Reason shown to business" : "Note shown to business"}
          </p>
          {partner.changes_requested_note}
        </div>
      )}

      <a
        href={`${adminBase}/onboarding/${partner.id}`}
        className="flex items-center justify-center gap-1.5 rounded-lg bg-gold px-4 py-2 text-sm font-medium text-black hover:bg-gold-hover transition-colors"
      >
        Open Review Detail <ArrowRight size={14} />
      </a>
    </div>
  );
}

// A tiny local button, matching this file's own established plain-<button>
// convention (unlike DeletionRequestDetailSheet, which uses the shadcn
// Button component) — kept consistent with the rest of THIS file rather
// than introducing a second button style into it.
function Button2({ children, variant, ...props }) {
  const styles = {
    default:     "border border-border bg-surface text-charcoal hover:bg-surface-muted",
    primary:     "bg-gold text-black hover:bg-gold-hover",
    destructive: "bg-destructive text-white hover:opacity-90",
  };
  return (
    <button
      {...props}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${styles[variant] ?? styles.default}`}
    >
      {children}
    </button>
  );
}

function SkeletonLoader() {
  return (
    <div className="space-y-6 pt-2">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-lg border border-border p-4">
            <div className="h-3 w-16 animate-pulse rounded bg-surface-muted mb-2" />
            <div className="h-6 w-20 animate-pulse rounded bg-surface-muted" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="h-48 animate-pulse rounded-lg bg-surface-muted" />
        ))}
      </div>
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-10 animate-pulse rounded-lg bg-surface-muted" />
        ))}
      </div>
    </div>
  );
}

export default function PartnerDetailModal({ partnerId, open, onOpenChange }) {
  const adminBase = getAdminBasePath(usePathname());
  const { data: partner, isLoading } = usePartner(partnerId);
  const sendEmail = useSendPartnerDashboardEmail();
  const resendInvite = useResendPartnerInvite();
  const updateLocale = useUpdatePartnerLocale(partnerId);
  const [emailSent, setEmailSent] = useState(false);
  const [inviteSent, setInviteSent] = useState(false);

  const referralLink = partner
    ? `${process.env.NEXT_PUBLIC_FRONTEND_URL}/passes?partner=${partner.referral_code}`
    : "";


  // Reset the "Email sent!" flag whenever the modal closes — done in the close
  // handler rather than an effect to avoid cascading renders.
  const handleOpenChange = (next) => {
    if (!next) {
      setEmailSent(false);
      setInviteSent(false);
    }
    onOpenChange(next);
  };

  const handleSendEmail = () => {
    sendEmail.mutate(partnerId, {
      onSuccess: () => {
        setEmailSent(true);
        setTimeout(() => setEmailSent(false), 3000);
      },
    });
  };

  const handleResendInvite = () => {
    resendInvite.mutate(partnerId, {
      onSuccess: () => {
        setInviteSent(true);
        setTimeout(() => setInviteSent(false), 3000);
      },
    });
  };

  const hasRewardData =
    partner?.rewards_by_status || partner?.earnings_by_pass_type;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={false} className="w-[90vw] max-w-[90vw] sm:max-w-[90vw] h-[90dvh] max-h-[90dvh] flex flex-col overflow-hidden p-0">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4 shrink-0">
          <div className="min-w-0">
            <DialogTitle className="text-base font-semibold text-charcoal truncate">
              {isLoading ? (
                <div className="h-5 w-40 animate-pulse rounded bg-surface-muted" />
              ) : (
                partner?.name ?? "Partner detail"
              )}
            </DialogTitle>
            {partner && (
              <p className="mt-0.5 text-xs text-muted-fg truncate">
                {partner.email}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {/* Client doc "LG - Review" point 4 ("Main language must
                control the complete account experience") — Admin can now
                view AND change this business's primary language, not just
                view it (this was entirely absent from the Partners view
                before). Writes the same real `partners.locale` column
                (migration 160) the business dashboard's own
                BusinessLocalizationProvider and Settings page read. */}
            {partner && (
              <div className="flex items-center gap-1" title="Business account language">
                {updateLocale.isPending && <Loader2 size={12} className="animate-spin text-muted-fg" />}
                <Select value={partner.locale ?? "en"} onValueChange={(v) => updateLocale.mutate(v)} disabled={updateLocale.isPending}>
                  <SelectTrigger className="h-7 w-[4.5rem] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">EN</SelectItem>
                    <SelectItem value="nl">NL</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {partner && (
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                  partner.status === "active"
                    ? "bg-success/10 text-success border-success/20"
                    : "bg-amber-50 text-amber-700 border-amber-200"
                }`}
                title="Business OS login status"
              >
                {partner.status === "active" ? "Login claimed" : "Invite pending"}
              </span>
            )}
            {partner && (
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                  partner.active
                    ? "bg-success/10 text-success border-success/20"
                    : "bg-muted text-muted-fg border-border"
                }`}
              >
                {partner.active ? "Active" : "Inactive"}
              </span>
            )}
            <button
              onClick={() => handleOpenChange(false)}
              className="rounded-md p-1.5 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {isLoading ? (
            <SkeletonLoader />
          ) : partner ? (
            <>
              {/* TASK 36 — onboarding review, only for a business still
                  going through (or having gone through) the self-
                  registration pipeline. `key={partner.id}` remounts this
                  fresh per partner — see the component's own doc comment. */}
              {partner.onboarding_status && partner.onboarding_status !== "live" && (
                <OnboardingReviewSection key={partner.id} partner={partner} />
              )}

              {/* Mollie Connect (8 Dec 2026): read-only connection status + Refresh */}
              <PartnerMollieSection key={`mollie-${partner.id}`} partnerId={partner.id} />

              {/* Stats cards */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatCard
                  label="Total referrals"
                  value={partner.total_referrals ?? 0}
                />
                <StatCard
                  label="Total rewards"
                  value={
                    partner.total_rewards != null
                      ? `€${partner.total_rewards.toFixed(2)}`
                      : "—"
                  }
                  sub="excl. invalid"
                />
                <StatCard
                  label="Pending"
                  value={
                    partner.rewards_by_status?.Pending != null
                      ? `€${partner.rewards_by_status.Pending.toFixed(2)}`
                      : "—"
                  }
                />
                <StatCard
                  label="Paid out"
                  value={
                    partner.rewards_by_status?.Paid != null
                      ? `€${partner.rewards_by_status.Paid.toFixed(2)}`
                      : "—"
                  }
                />
              </div>

              {/* Charts — only render when backend returns reward aggregation data */}
              {hasRewardData && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {partner.earnings_by_pass_type && (
                    <EarningsByPassTypeChart data={partner.earnings_by_pass_type} />
                  )}
                  {partner.rewards_by_status && (
                    <RewardsByStatusChart data={partner.rewards_by_status} />
                  )}
                </div>
              )}

              {/* Referral link + actions */}
              <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-fg">
                  Referral
                </p>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-fg shrink-0">Code</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs text-charcoal">
                      {partner.referral_code}
                    </span>
                    <CopyButton text={partner.referral_code} />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-fg shrink-0">Link</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs text-charcoal truncate">
                      {referralLink}
                    </span>
                    <CopyButton text={referralLink} />
                    <a
                      href={referralLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-muted-fg hover:text-gold transition-colors shrink-0"
                    >
                      <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-fg">Joined</span>
                  <span className="text-xs text-charcoal">
                    {formatDate(partner.created_at)}
                  </span>
                </div>
              </div>

              {/* Linked locations */}
              <div>
                <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
                  Linked locations ({partner.locations?.length ?? 0})
                </p>
                {partner.locations?.length > 0 ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {partner.locations.map((loc) => (
                      <div key={loc.id} className="rounded-lg border border-border bg-surface overflow-hidden">
                        {/* Location header row */}
                        <a
                          href={`${adminBase}/locations/${loc.id}${partner?.submitted_at ? "?product=lg" : ""}`}
                          className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-muted"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-charcoal">{loc.name}</p>
                            <p className="truncate text-xs text-muted-fg">
                              {[loc.category, loc.city].filter(Boolean).join(" · ") || "—"}
                            </p>
                          </div>
                          <span className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            loc.active ? "bg-success/10 text-success border-success/20" : "bg-muted text-muted-fg border-border"
                          }`}>
                            {loc.active ? "Active" : "Inactive"}
                          </span>
                        </a>

                        {/* Claim QR section */}
                        {loc.claim_url && (
                          <div className="border-t border-border px-4 py-3 flex items-center gap-4">
                            <div className="shrink-0">
                              <QRCodeSVG value={loc.claim_url} size={72} level="M" />
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted-fg">
                                <QrCode size={10} />
                                Claim QR
                              </p>
                              <p className="break-all font-mono text-[10px] text-muted-fg leading-relaxed">
                                {loc.claim_url}
                              </p>
                              <CopyButton text={loc.claim_url} />
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-fg">
                    No locations linked. Open a location and pick this vendor in its edit form.
                  </p>
                )}
              </div>

              {/* Send email */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                  {emailSent ? "Email sent!" : "Resend dashboard email"}
                </button>
                <button
                  onClick={handleResendInvite}
                  disabled={resendInvite.isPending || inviteSent}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {resendInvite.isPending ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <KeyRound size={14} />
                  )}
                  {inviteSent ? "Invite sent!" : "Resend Business OS invite"}
                </button>
              </div>

              {/* Referral history table */}
              <div>
                <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
                  Referral history ({partner.referral_history?.length ?? 0})
                </p>

                {partner.referral_history?.length > 0 ? (
                  <div className="rounded-lg border border-border overflow-hidden">
                    <div className="grid grid-cols-[1fr_auto_auto_auto] gap-3 border-b border-border bg-surface-muted px-4 py-2.5 text-xs font-medium uppercase tracking-wider text-muted-fg">
                      <span>Pass</span>
                      <span className="hidden sm:block">Reward</span>
                      <span>Status</span>
                      <span>Date</span>
                    </div>
                    <div className="divide-y divide-border">
                      {partner.referral_history.map((r, i) => (
                        <div
                          key={i}
                          className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-3 px-4 py-3"
                        >
                          <div>
                            <p className="text-xs font-medium text-charcoal">
                              {PASS_LABELS[r.pass_type] ?? r.pass_type}
                            </p>
                            {r.pass_code && (
                              <p className="font-mono text-[10px] text-muted-fg">
                                {r.pass_code}
                              </p>
                            )}
                          </div>
                          <span className="hidden text-xs font-medium text-charcoal sm:block">
                            {r.reward_amount != null
                              ? `€${Number(r.reward_amount).toFixed(2)}`
                              : "—"}
                          </span>
                          <span>
                            {r.status ? (
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                  STATUS_BG[r.status] ?? "bg-muted text-muted-fg border-border"
                                }`}
                              >
                                {r.status}
                              </span>
                            ) : (
                              <span className="text-xs text-muted-fg">—</span>
                            )}
                          </span>
                          <span className="text-xs text-muted-fg whitespace-nowrap">
                            {formatDate(r.created_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-fg">No referrals yet.</p>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-fg">Partner not found.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
