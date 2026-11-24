"use client";

/**
 * Direct client request (2026-09-16) — Review Queue for a LIVE business's
 * material profile-field changes (name/category/address/map location).
 * Own page, mirroring /admin/onboarding's own list/detail shape — this is
 * a genuinely separate, ongoing (post-live) lifecycle, not a variant of
 * the one-time initial onboarding review.
 */
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardEdit } from "lucide-react";
import { useProfileChanges } from "@/hooks/useProfileChanges";
import { getAdminBasePath } from "@/lib/adminPortal";
import PageHeader from "@/components/admin/PageHeader";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/utils";

const PAGE_SIZE = 20;

const STATUS_LABEL = {
  pending: "Pending",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Rejected",
};

const STATUS_STYLE = {
  pending: "bg-yellow-50 text-yellow-700 border-yellow-200",
  changes_requested: "bg-orange-50 text-orange-700 border-orange-200",
  approved: "bg-success/10 text-success border-success/20",
  rejected: "bg-destructive/10 text-destructive border-destructive/20",
};

export default function ProfileChangesQueuePage() {
  const basePath = getAdminBasePath(usePathname());
  const [status, setStatus] = useState("pending");
  const [page, setPage] = useState(1);

  const params = { page, limit: PAGE_SIZE, ...(status && status !== "all" ? { status } : {}) };
  const { data, isLoading } = useProfileChanges(params);

  const rows = data?.data ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const handleStatusChange = (val) => {
    setStatus(val);
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Business profile changes"
        description={`${total} request${total !== 1 ? "s" : ""} total`}
        actions={
          <Select value={status} onValueChange={handleStatusChange}>
            <SelectTrigger className="w-48 cursor-pointer">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="changes_requested">Changes requested</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
            </SelectContent>
          </Select>
        }
      />

      <div className="space-y-4 p-6">
        <div className="rounded-lg border border-border bg-surface overflow-x-auto">
          <div className="grid grid-cols-[1.4fr_1fr_1fr_140px] min-w-[700px] items-center gap-3 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span>Business</span>
            <span>Fields changed</span>
            <span>Requested</span>
            <span>Status</span>
          </div>

          <div className="divide-y divide-border min-w-[700px]">
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[1.4fr_1fr_1fr_140px] items-center gap-3 px-5 py-3.5">
                  {Array.from({ length: 4 }).map((__, j) => (
                    <div key={j} className="h-3.5 w-full animate-pulse rounded bg-surface-muted" />
                  ))}
                </div>
              ))
            ) : rows.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center text-sm text-muted-fg">
                <ClipboardEdit size={32} className="opacity-30" />
                <p>No requests{status !== "all" ? " match this filter" : " yet."}</p>
              </div>
            ) : (
              rows.map((r) => (
                <Link
                  key={r.id}
                  href={`${basePath}/profile-changes/${r.id}`}
                  className="grid w-full grid-cols-[1.4fr_1fr_1fr_140px] items-center gap-3 px-5 py-3.5 text-left cursor-pointer hover:bg-surface-muted transition-colors"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-charcoal">{r.location?.name ?? r.partner?.name}</p>
                    <p className="truncate text-xs text-muted-fg">{r.partner?.email}</p>
                  </div>
                  <span className="truncate text-xs text-muted-fg">{Object.keys(r.proposed_fields ?? {}).join(", ")}</span>
                  <span className="text-xs text-muted-fg tabular-nums whitespace-nowrap">{formatDate(r.requested_at)}</span>
                  <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[r.status] ?? "bg-muted text-muted-fg border-border"}`}>
                    {STATUS_LABEL[r.status] ?? r.status}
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
              <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="cursor-pointer">Prev</Button>
              <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="cursor-pointer">Next</Button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
