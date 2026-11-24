"use client";

import { useQueries } from "@tanstack/react-query";
import Link from "next/link";
import {
  Ticket, Users, Handshake, MessageSquare,
  Mail, CheckCircle2, Clock, ArrowRight,
  MapPin, Percent, ShoppingCart, Gift, Coins,
  AlertTriangle,
} from "lucide-react";
import { keys } from "@/lib/query/keys";
import { passService } from "@/services/passService";
import { inquiryService } from "@/services/inquiryService";
import { contactService } from "@/services/contactService";
import { useDashboardStats } from "@/hooks/useDashboard";
import StatCard from "@/components/admin/StatCard";
import PageHeader from "@/components/admin/PageHeader";
import { formatDate } from "@/utils";
import { cn } from "@/lib/utils";

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");

// Direct user request ("rethink the dashboard so admin never misses
// important things") — every entry here is a REAL pending/actionable count
// from `admin.dashboard.service.js:getNeedsAttention()` (see that file's own
// header comment for exactly which table/status each one reads), not a
// fabricated metric. `key` matches the `needs_attention` response field.
// Direct user request (2026-10-05) — now that LocalGifts has its own
// dedicated portal/dashboard (`/lg-admin`, which carries its own filtered
// copy of this same list), every LG-only entry was removed here so the
// classic /admin dashboard goes back to Locals Choice (+ genuinely shared)
// signals only.
const ATTENTION_ITEMS = [
  { key: "payout_details_pending_review", label: "Payout details awaiting verification", href: "/admin/payouts" },
  { key: "lc_payouts_pending", label: "Locals Choice payouts pending", href: "/admin/payouts" },
  { key: "deletion_requests", label: "Account/location deletion requests", href: "/admin/deletion-requests" },
  { key: "unread_inquiries", label: "Unread business inquiries", href: "/admin/inquiries" },
  { key: "unread_contact", label: "Unread contact messages", href: "/admin/contact" },
];

function AttentionCard({ label, count, href, loading }) {
  // Real bug found live: this used to be `!loading && (count ?? 0) === 0`,
  // which made `isClear` false WHILE loading (since `!loading` is false) —
  // every card rendered with the alarming destructive/red border+background
  // immediately, then snapped to its real neutral/red color only once the
  // count arrived a moment later. Treat "loading" as its own neutral state
  // (same box style as "clear"), so the border/background never has to
  // change color out from under the skeleton.
  const isClear = loading || (count ?? 0) === 0;
  return (
    <Link
      href={href}
      className={cn(
        "flex items-center justify-between gap-3 rounded-lg border p-3.5 transition-colors",
        isClear
          ? "border-border bg-surface hover:bg-surface-muted"
          : "border-destructive/25 bg-destructive/5 hover:bg-destructive/10"
      )}
    >
      <div className="min-w-0">
        <p className={cn("text-xs font-medium", isClear ? "text-muted-fg" : "text-destructive")}>{label}</p>
        {loading ? (
          <div className="mt-1.5 h-6 w-8 animate-pulse rounded bg-surface-muted" />
        ) : (
          <p className={cn("mt-0.5 text-xl font-bold", isClear ? "text-charcoal" : "text-destructive")}>{count}</p>
        )}
      </div>
      {!loading && (
        isClear
          ? <CheckCircle2 size={16} className="shrink-0 text-success" />
          : <AlertTriangle size={16} className="shrink-0 text-destructive" />
      )}
    </Link>
  );
}

const PASS_STATUS_STYLE = {
  Active:  { label: "Active",  className: "bg-success/10 text-success border-success/20" },
  Expired: { label: "Expired", className: "bg-muted text-muted-fg border-border" },
  Invalid: { label: "Invalid", className: "bg-destructive/10 text-destructive border-destructive/20" },
};

const PASS_TYPE_LABEL = {
  "3days":   "3 Days",
  "3weeks":  "3 Weeks",
  "3months": "3 Months",
  "1year":   "1 Year",
};

export default function AdminDashboardPage() {
  const { data: stats, isLoading: statsLoading } = useDashboardStats();

  const results = useQueries({
    queries: [
      { queryKey: keys.inquiries.list({ read: false }), queryFn: () => inquiryService.list({ read: false }) },
      { queryKey: keys.contact.list({ read: false }),   queryFn: () => contactService.list({ read: false }) },
      { queryKey: keys.passes.list({ limit: 5 }),       queryFn: () => passService.list({ limit: 5 }) },
    ],
  });

  const [inquiries, contact, recentPasses] = results;
  const panelsLoading = results.some((r) => r.isLoading);
  const loading = statsLoading;

  const unreadInquiries = Array.isArray(inquiries.data) ? inquiries.data.length : null;
  const unreadContact   = Array.isArray(contact.data)   ? contact.data.length   : null;

  const passes     = recentPasses.data?.data ?? [];
  const inboxInquiries = Array.isArray(inquiries.data) ? inquiries.data.slice(0, 4) : [];
  const inboxContact   = Array.isArray(contact.data)   ? contact.data.slice(0, 4)   : [];

  const attentionTotal = stats?.needs_attention
    ? Object.values(stats.needs_attention).reduce((sum, n) => sum + (n ?? 0), 0)
    : 0;

  return (
    <>
      <PageHeader title="Dashboard" description="Live overview across Locals Choice and LocalGifts" />

      <div className="space-y-8 p-6">
        {/* Needs Attention — every real pending/actionable queue across both products */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-medium uppercase tracking-wider text-muted-fg">Needs Attention</h2>
            {!loading && attentionTotal > 0 && (
              <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-semibold text-destructive">
                {attentionTotal} item{attentionTotal !== 1 ? "s" : ""} need{attentionTotal === 1 ? "s" : ""} action
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {ATTENTION_ITEMS.map((item) => (
              <AttentionCard
                key={item.key}
                label={item.label}
                count={stats?.needs_attention?.[item.key]}
                href={item.href}
                loading={loading}
              />
            ))}
          </div>
        </section>

        {/* Passes */}
        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-fg">Passes</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="Total Passes" value={stats?.passes?.total}   icon={Ticket}       loading={loading} href="/admin/passes" />
            <StatCard label="Active"        value={stats?.passes?.active}  icon={CheckCircle2} loading={loading} accent="green" sub="Currently valid" href="/admin/passes?status=Active" />
            <StatCard label="Expired"       value={stats?.passes?.expired} icon={Clock}        loading={loading} sub="Past expiry" href="/admin/passes?status=Expired" />
          </div>
        </section>

        {/* Catalog */}
        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-fg">Catalog</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <StatCard label="Active Locations" value={stats?.locations?.active} icon={MapPin}   loading={loading} sub={stats ? `${stats.locations.total} total` : undefined} href="/admin/locations" />
            <StatCard label="Active Deals"     value={stats?.deals?.active}     icon={Percent}  loading={loading} sub={stats ? `${stats.deals.total} total` : undefined} href="/admin/locations" />
          </div>
        </section>

        {/* Sales & Referrals */}
        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-fg">Sales & Referrals</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="Purchases" value={stats?.purchases?.count} icon={ShoppingCart} loading={loading} accent="green" sub={stats ? `${euros(stats.purchases.revenue_cents)} revenue` : undefined} href="/admin/passes" />
            <StatCard label="Referrals" value={stats?.referrals?.total} icon={Gift}         loading={loading} sub="Referred purchases" href="/admin/customers" />
            <StatCard label="Rewards"   value={stats ? `€${stats.rewards.total.toFixed(2)}` : null} icon={Coins} loading={loading} sub={stats ? `€${stats.rewards.pending.toFixed(2)} pending · €${stats.rewards.paid.toFixed(2)} paid` : undefined} href="/admin/partners" />
          </div>
        </section>

        {/* People & Inbox */}
        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-fg">People & Inbox</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Customers"        value={stats?.customers}        icon={Users}         loading={loading} href="/admin/customers" />
            <StatCard label="Active Partners"  value={stats?.partners?.active} icon={Handshake}     loading={loading} sub={stats ? `${stats.partners.total} total` : undefined} href="/admin/partners" />
            <StatCard label="Unread Inquiries" value={unreadInquiries}         icon={MessageSquare} loading={panelsLoading} sub="Business / partner enquiries" href="/admin/inquiries" />
            <StatCard label="Unread Messages"  value={unreadContact}           icon={Mail}          loading={panelsLoading} sub="Contact form submissions" href="/admin/contact" />
          </div>
        </section>

        {/* Bottom panels */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Recent passes */}
          <section className="rounded-lg border border-border bg-surface">
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <h2 className="text-sm font-medium text-charcoal">Recent Passes</h2>
              <Link href="/admin/passes" className="flex items-center gap-1 text-xs text-gold hover:text-gold-hover">
                View all <ArrowRight size={12} />
              </Link>
            </div>
            <div className="divide-y divide-border">
              {panelsLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center justify-between px-5 py-3">
                    <div className="space-y-1.5">
                      <div className="h-3.5 w-28 animate-pulse rounded bg-surface-muted" />
                      <div className="h-3 w-20 animate-pulse rounded bg-surface-muted" />
                    </div>
                    <div className="h-5 w-14 animate-pulse rounded bg-surface-muted" />
                  </div>
                ))
              ) : passes.length === 0 ? (
                <p className="px-5 py-6 text-center text-sm text-muted-fg">No passes yet.</p>
              ) : (
                passes.map((pass) => {
                  const s = PASS_STATUS_STYLE[pass.status] ?? PASS_STATUS_STYLE.Invalid;
                  return (
                    <div key={pass.id} className="flex items-center justify-between px-5 py-3">
                      <div>
                        <p className="font-mono text-sm text-charcoal">{pass.pass_id}</p>
                        <p className="text-xs text-muted-fg">
                          {PASS_TYPE_LABEL[pass.pass_type] ?? pass.pass_type} · {formatDate(pass.created_at)}
                        </p>
                      </div>
                      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${s.className}`}>
                        {s.label}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Unread inbox */}
          <section className="rounded-lg border border-border bg-surface">
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <h2 className="text-sm font-medium text-charcoal">Unread Inbox</h2>
              <div className="flex items-center gap-3">
                <Link href="/admin/inquiries" className="flex items-center gap-1 text-xs text-gold hover:text-gold-hover">
                  Inquiries <ArrowRight size={12} />
                </Link>
                <Link href="/admin/contact" className="flex items-center gap-1 text-xs text-gold hover:text-gold-hover">
                  Contact <ArrowRight size={12} />
                </Link>
              </div>
            </div>
            <div className="divide-y divide-border">
              {panelsLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center justify-between px-5 py-3">
                    <div className="space-y-1.5">
                      <div className="h-3.5 w-32 animate-pulse rounded bg-surface-muted" />
                      <div className="h-3 w-24 animate-pulse rounded bg-surface-muted" />
                    </div>
                    <div className="h-4 w-12 animate-pulse rounded bg-surface-muted" />
                  </div>
                ))
              ) : inboxInquiries.length === 0 && inboxContact.length === 0 ? (
                <p className="px-5 py-6 text-center text-sm text-muted-fg">Inbox is clear.</p>
              ) : (
                <>
                  {inboxInquiries.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm text-charcoal">{item.business_name}</p>
                        <p className="truncate text-xs text-muted-fg">{item.email} · {formatDate(item.created_at)}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-gold/10 px-2 py-0.5 text-xs font-medium text-gold">
                        Inquiry
                      </span>
                    </div>
                  ))}
                  {inboxContact.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm text-charcoal">{item.name}</p>
                        <p className="truncate text-xs text-muted-fg">{item.email} · {formatDate(item.created_at)}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-muted-fg">
                        Contact
                      </span>
                    </div>
                  ))}
                </>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
