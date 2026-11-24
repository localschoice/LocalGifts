"use client";

/**
 * A4 Menu reviews queue: submitted Structured Menu revisions. Separate from "Business reviews", which is the one-time business + first-Gift
 * review; approving a menu here never changes a business's status.
 */
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UtensilsCrossed } from "lucide-react";
import { useMenuReviews } from "@/hooks/useMenuReviews";
import { getAdminBasePath } from "@/lib/adminPortal";
import PageHeader from "@/components/admin/PageHeader";
import { MenuStatusBadge } from "@/components/admin/MenuReviewParts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/utils";

const PAGE_SIZE = 20;

export default function MenuReviewsQueuePage() {
  const basePath = getAdminBasePath(usePathname());
  const [status, setStatus] = useState("IN_REVIEW");
  const [page, setPage] = useState(1);

  const { data, isLoading } = useMenuReviews({ page, limit: PAGE_SIZE, ...(status !== "all" ? { status } : {}) });
  const rows = data?.data ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="Menu reviews"
        description={`${total} request${total !== 1 ? "s" : ""} total`}
        actions={
          <Select value={status} onValueChange={(value) => { setStatus(value); setPage(1); }}>
            <SelectTrigger className="w-48 cursor-pointer"><SelectValue placeholder="All statuses" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="IN_REVIEW">In review</SelectItem>
              <SelectItem value="CHANGES_REQUIRED">Changes required</SelectItem>
              <SelectItem value="APPROVED">Approved</SelectItem>
              <SelectItem value="PUBLISHED">Published</SelectItem>
            </SelectContent>
          </Select>
        }
      />

      <div className="space-y-4 p-6">
        <div className="rounded-lg border border-border bg-surface overflow-x-auto">
          <div className="grid grid-cols-[1.4fr_0.8fr_1fr_140px] min-w-[640px] items-center gap-3 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span>Business</span>
            <span>Version</span>
            <span>Submitted on</span>
            <span>Status</span>
          </div>
          <div className="divide-y divide-border min-w-[640px]">
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[1.4fr_0.8fr_1fr_140px] items-center gap-3 px-5 py-3.5">
                  {Array.from({ length: 4 }).map((__, j) => <div key={j} className="h-3.5 w-full animate-pulse rounded bg-surface-muted" />)}
                </div>
              ))
            ) : rows.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center text-sm text-muted-fg">
                <UtensilsCrossed size={32} className="opacity-30" />
                <p>No menus to review.</p>
              </div>
            ) : (
              rows.map((r) => (
                <Link key={r.id} href={`${basePath}/menu-reviews/${r.id}`} className="grid w-full grid-cols-[1.4fr_0.8fr_1fr_140px] items-center gap-3 px-5 py-3.5 text-left cursor-pointer hover:bg-surface-muted transition-colors">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-charcoal" data-no-translate>{r.location?.name}</p>
                    <p className="truncate text-xs text-muted-fg">{r.location?.business_live ? "LIVE" : "Not LIVE yet"}</p>
                  </div>
                  <span className="text-xs text-muted-fg">{`v${r.revision_number} · ${r.counts?.items} items`}</span>
                  <span className="text-xs text-muted-fg tabular-nums whitespace-nowrap">{formatDate(r.submitted_at)}</span>
                  <MenuStatusBadge status={r.status} />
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
