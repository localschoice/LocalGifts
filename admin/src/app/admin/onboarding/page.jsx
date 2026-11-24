"use client";

/**
 * Onboarding Admin (Track 04, TASK 3) — Review Queue (board screen 01
 * "Overzicht"/"Review queue"). List/triage view ONLY — no Review Detail,
 * no Approve/Request Changes/Reject/Confirm Go Live UI here (task 4, and
 * task 5 for Confirm Go Live specifically). Each row deep-links to
 * `/admin/onboarding/:partnerId`, which renders a placeholder for now.
 *
 * Table/pagination/empty-state conventions matched to
 * `app/admin/deletion-requests/page.jsx` (this codebase's own closest
 * pending/approved/rejected list precedent) and `app/admin/partners/page.jsx`
 * (the existing onboarding_status Select + badge pattern) — not a new
 * pattern invented for this page.
 *
 * "Assignee" filter deliberately NOT built — investigated per this task's
 * own brief: no assignee concept exists anywhere in this admin codebase
 * (no admin-to-application table/column), and the root contract's own
 * written rules never mention one. The board's filter row naming it is
 * aspirational visual content beyond what the spec text actually requires
 * — scoped out, not silently dropped without explanation.
 *
 * "Review target" filter also not exposed — this queue's own backend is
 * hard-scoped to `business_and_first_gift` reviews only (see
 * services/admin.onboardingReviews.service.js's own doc comment); every row
 * here always has that same value, so a filter over a constant isn't real.
 */
import { useState } from "react";
import { useUrlParam } from "@/hooks/useUrlParam";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardCheck, Search, Sparkles } from "lucide-react";
import { useOnboardingReviews } from "@/hooks/useOnboardingReviews";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ONBOARDING_STATUS_STYLE, ONBOARDING_STATUS_LABEL } from "@/lib/onboardingStatus";
import { formatDateTime } from "@/utils";

const PAGE_SIZE = 20;

// Every status a self-registered business can actually be in (excludes
// 'draft' — a draft business has never submitted, so it never has a
// partner_onboarding_reviews row and can never appear in this queue at all;
// listed here only for the Select's own filter options, not because the
// backend needs it echoed back).
const STATUS_OPTIONS = [
  "in_review",
  "changes_required",
  "approved_awaiting_payment",
  "paid_awaiting_activation",
  "rejected",
  "live",
];

function formatAge(days) {
  if (days == null) return "—";
  if (days === 0) return "Today";
  if (days === 1) return "1 day";
  return `${days} days`;
}

export default function OnboardingReviewQueuePage() {
  // Direct user bug report — this queue is 100% LG data either way, but
  // clicking a row used to always hard-link to /admin/onboarding/:id,
  // bouncing an /lg-admin visitor out into the classic LC-chrome admin
  // shell. Base the row link on which portal is actually being viewed.
  const pathname = usePathname();
  const basePath = pathname.startsWith("/lg-admin") ? "/lg-admin/onboarding" : "/admin/onboarding";
  const [status, setStatus] = useUrlParam("status", ""); // dashboard cards deep-link here, e.g. ?status=in_review
  const [sort, setSort] = useState("oldest");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const params = { page, limit: PAGE_SIZE, sort, ...(status && { onboarding_status: status }), ...(search && { search }) };
  const { data, isLoading } = useOnboardingReviews(params);

  const rows = data?.data ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const handleStatusChange = (val) => {
    setStatus(val === "all" ? "" : val);
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Business reviews"
        description={`${total} application${total !== 1 ? "s" : ""} total`}
        actions={
          <div className="flex items-center gap-2">
            {/* Assisted onboarding is LocalGifts-only. */}
            {pathname.startsWith("/lg-admin") && (
              <Link href="/lg-admin/onboarding/assisted">
                <Button className="cursor-pointer bg-primary text-white hover:bg-primary/90 text-xs">
                  <Sparkles className="mr-1.5 size-3.5 text-gold" /> Assisted Onboarding
                </Button>
              </Link>
            )}
            <Select value={sort} onValueChange={setSort}>
              <SelectTrigger className="w-40 cursor-pointer">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="oldest">Oldest first</SelectItem>
                <SelectItem value="newest">Newest first</SelectItem>
              </SelectContent>
            </Select>
            <Select value={status || "all"} onValueChange={handleStatusChange}>
              <SelectTrigger className="w-48 cursor-pointer">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s}>{ONBOARDING_STATUS_LABEL[s] ?? s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />

      <div className="space-y-4 p-6">
        <div className="relative w-72">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-fg" />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search by business name or email…"
            className="pl-8"
          />
        </div>

        <div className="rounded-lg border border-border bg-surface overflow-x-auto">
          <div className="grid grid-cols-[1.4fr_1fr_90px_90px_140px_160px] min-w-[900px] items-center gap-3 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span>Business</span>
            <span>Status</span>
            <span>Revision</span>
            <span>Age</span>
            <span>Submitted</span>
            <span>Next action</span>
          </div>

          <div className="divide-y divide-border min-w-[900px]">
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[1.4fr_1fr_90px_90px_140px_160px] items-center gap-3 px-5 py-3.5">
                  {Array.from({ length: 6 }).map((__, j) => (
                    <div key={j} className="h-3.5 w-full animate-pulse rounded bg-surface-muted" />
                  ))}
                </div>
              ))
            ) : rows.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center text-sm text-muted-fg">
                <ClipboardCheck size={32} className="opacity-30" />
                <p>No applications{status || search ? " match this filter" : " yet."}</p>
              </div>
            ) : (
              rows.map((r) => (
                <Link
                  key={r.partner_id}
                  href={`${basePath}/${r.partner_id}?revision=${r.review.revision}`}
                  className="grid w-full grid-cols-[1.4fr_1fr_90px_90px_140px_160px] items-center gap-3 px-5 py-3.5 text-left cursor-pointer hover:bg-surface-muted transition-colors"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-charcoal">{r.partner_name}</p>
                    <p className="truncate text-xs text-muted-fg">{r.partner_email}</p>
                  </div>

                  <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${ONBOARDING_STATUS_STYLE[r.onboarding_status] ?? "bg-muted text-muted-fg border-border"}`}>
                    {ONBOARDING_STATUS_LABEL[r.onboarding_status] ?? r.onboarding_status}
                  </span>

                  <span className="text-xs text-muted-fg tabular-nums">Rev. {r.review.revision}</span>

                  <span className="text-xs text-muted-fg tabular-nums whitespace-nowrap">{formatAge(r.age_days)}</span>

                  <span className="text-xs text-muted-fg tabular-nums whitespace-nowrap">{formatDateTime(r.review.submitted_at)}</span>

                  <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                    r.actionable ? "bg-yellow-50 text-yellow-700 border-yellow-200" : "bg-muted text-muted-fg border-border"
                  }`}>
                    {r.actionable ? "Needs review" : "—"}
                  </span>
                </Link>
              ))
            )}
          </div>
        </div>

        {!isLoading && total > PAGE_SIZE && (
          <div className="flex items-center justify-between text-sm text-muted-fg">
            <span>Page {page} of {totalPages}</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="cursor-pointer">
                Prev
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="cursor-pointer">
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
