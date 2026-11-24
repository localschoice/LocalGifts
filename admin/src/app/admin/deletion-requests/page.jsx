"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, UserX } from "lucide-react";
import { useDeletionRequests } from "@/hooks/useDeletionRequests";
import PageHeader from "@/components/admin/PageHeader";
import DeletionRequestDetailSheet from "@/components/admin/DeletionRequestDetailSheet";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const PAGE_SIZE = 20;

const STATUS_STYLE = {
  pending:  "bg-yellow-50 text-yellow-700 border-yellow-200",
  approved: "bg-green-50  text-green-700  border-green-200",
  rejected: "bg-red-50    text-red-600    border-red-200",
};

const STATUS_LABEL = {
  pending:  "Pending",
  approved: "Approved",
  rejected: "Rejected",
};

const KIND_STYLE = {
  account:  "bg-blue-50   text-blue-700  border-blue-200",
  location: "bg-purple-50 text-purple-700 border-purple-200",
};

export default function DeletionRequestsPage() {
  const [status, setStatus] = useState("");
  const [page,   setPage]   = useState(1);

  const [sheetOpen,       setSheetOpen]       = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);

  const params = { page, limit: PAGE_SIZE, ...(status && { status }) };
  const { data, isLoading } = useDeletionRequests(params);

  const requests   = data?.data  ?? [];
  const total      = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const handleStatusChange = (val) => { setStatus(val === "all" ? "" : val); setPage(1); };

  const openDetail = (request) => {
    setSelectedRequest(request);
    setSheetOpen(true);
  };

  return (
    <>
      <PageHeader
        title="Deletion Requests"
        description={`${total} request${total !== 1 ? "s" : ""} total`}
        actions={
          <Select value={status || "all"} onValueChange={handleStatusChange}>
            <SelectTrigger className="w-36 cursor-pointer">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
            </SelectContent>
          </Select>
        }
      />

      <div className="space-y-4 p-6">
        <div className="rounded-lg border border-border bg-surface overflow-x-auto">
          {/* Header */}
          <div className="grid grid-cols-[160px_100px_1fr_1fr_1fr_110px_160px] min-w-[1100px] items-center gap-3 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span>Requested At</span>
            <span>Kind</span>
            <span>From</span>
            <span>Email</span>
            <span>Reason</span>
            <span>Status</span>
            <span>Resolved At</span>
          </div>

          {/* Rows */}
          <div className="divide-y divide-border min-w-[1100px]">
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[160px_100px_1fr_1fr_1fr_110px_160px] items-center gap-3 px-5 py-3.5">
                  {Array.from({ length: 7 }).map((__, j) => (
                    <div key={j} className="h-3.5 w-full animate-pulse rounded bg-surface-muted" />
                  ))}
                </div>
              ))
            ) : requests.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center text-sm text-muted-fg">
                <UserX size={32} className="opacity-30" />
                <p>No deletion requests.</p>
              </div>
            ) : (
              requests.map((r) => (
                <button
                  key={`${r.kind}-${r.id}`}
                  type="button"
                  onClick={() => openDetail(r)}
                  className="grid w-full grid-cols-[160px_100px_1fr_1fr_1fr_110px_160px] items-center gap-3 px-5 py-3.5 text-left cursor-pointer hover:bg-surface-muted transition-colors"
                >
                  <span className="text-xs text-muted-fg tabular-nums whitespace-nowrap">
                    {formatDateTime(r.requested_at)}
                  </span>

                  <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${KIND_STYLE[r.kind] ?? "bg-muted text-muted-fg border-border"}`}>
                    {r.kind === "location" ? "Business" : "Account"}
                  </span>

                  <span className="truncate text-sm font-medium text-charcoal">
                    {(r.kind === "location" ? r.location_name : r.customer_name) ?? <span className="opacity-40">—</span>}
                  </span>

                  <span className="truncate text-xs text-muted-fg">
                    {(r.kind === "location" ? r.partner_email : r.customer_email) ?? <span className="opacity-40">—</span>}
                  </span>

                  <span className="truncate text-xs text-muted-fg" title={r.reason ?? ""}>
                    {r.reason ?? <span className="opacity-40">—</span>}
                  </span>

                  <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLE[r.status] ?? "bg-muted text-muted-fg border-border"}`}>
                    {STATUS_LABEL[r.status] ?? r.status}
                  </span>

                  <span className="text-xs text-muted-fg tabular-nums whitespace-nowrap">
                    {r.resolved_at ? formatDateTime(r.resolved_at) : <span className="opacity-40">—</span>}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Pagination */}
        {!isLoading && total > PAGE_SIZE && (
          <div className="flex items-center justify-between text-sm text-muted-fg">
            <span>Page {page} of {totalPages}</span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="cursor-pointer"
              >
                <ChevronLeft size={15} />
                Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="cursor-pointer"
              >
                Next
                <ChevronRight size={15} />
              </Button>
            </div>
          </div>
        )}
      </div>

      <DeletionRequestDetailSheet
        request={selectedRequest}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
      />
    </>
  );
}
