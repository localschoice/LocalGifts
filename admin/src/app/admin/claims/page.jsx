"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardList } from "lucide-react";
import { useClaims } from "@/hooks/useClaims";
import PageHeader from "@/components/admin/PageHeader";
import CustomerDetailSheet from "@/components/admin/CustomerDetailSheet";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/utils";

const PAGE_SIZE = 50;

const TODAY = new Date().toISOString().slice(0, 10);

const STATUS_STYLE = {
  pending:  "bg-yellow-50 text-yellow-700 border-yellow-200",
  accepted: "bg-green-50  text-green-700  border-green-200",
  rejected: "bg-red-50    text-red-600    border-red-200",
};

const STATUS_LABEL = {
  pending:  "Pending",
  accepted: "Accepted",
  rejected: "Rejected",
};

const PASS_TYPE_LABEL = {
  "3days":   "3 Days",
  "3weeks":  "3 Weeks",
  "3months": "3 Months",
  "1year":   "1 Year",
};

const DEAL_TYPE_STYLE = {
  "Direct Benefit": "bg-gold/10 text-gold border-gold/20",
  "Loyalty Reward":  "bg-blue-50 text-blue-600 border-blue-200",
  "Spend & Unlock":  "bg-purple-50 text-purple-600 border-purple-200",
};

export default function ClaimsPage() {
  const [status,   setStatus]   = useState("");
  const [dateFrom, setDateFrom] = useState(TODAY);
  const [dateTo,   setDateTo]   = useState(TODAY);
  const [page,     setPage]     = useState(1);

  const [customerSheetOpen,  setCustomerSheetOpen]  = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);

  const params = {
    page,
    ...(status   && { status }),
    ...(dateFrom && { date_from: dateFrom }),
    ...(dateTo   && { date_to:   dateTo }),
  };

  const { data, isLoading } = useClaims(params);
  const claims    = data?.claims      ?? [];
  const total     = data?.total       ?? 0;
  const totalPages = data?.total_pages ?? 1;

  const handleStatusChange = (val) => { setStatus(val === "all" ? "" : val); setPage(1); };
  const handleDateFrom     = (e)   => { setDateFrom(e.target.value); setPage(1); };
  const handleDateTo       = (e)   => { setDateTo(e.target.value);   setPage(1); };
  const clearFilters       = ()    => { setStatus(""); setDateFrom(""); setDateTo(""); setPage(1); };
  const hasFilters         = status || dateFrom || dateTo;

  const openCustomerDetail = (customerId, e) => {
    e.stopPropagation();
    setSelectedCustomerId(customerId);
    setCustomerSheetOpen(true);
  };

  return (
    <>
      <PageHeader
        title="Claims"
        description={`${total} claim${total !== 1 ? "s" : ""} total`}
      />

      <div className="space-y-4 p-6">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
          <Select value={status || "all"} onValueChange={handleStatusChange}>
            <SelectTrigger className="w-36 cursor-pointer">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="accepted">Accepted</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
            </SelectContent>
          </Select>

          <div className="flex items-center gap-2">
            <Input
              type="date"
              value={dateFrom}
              onChange={handleDateFrom}
              className="w-36 cursor-pointer"
              title="From date"
            />
            <span className="text-xs text-muted-fg">to</span>
            <Input
              type="date"
              value={dateTo}
              onChange={handleDateTo}
              className="w-36 cursor-pointer"
              title="To date"
            />
          </div>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="cursor-pointer text-muted-fg">
              Clear filters
            </Button>
          )}
        </div>

        {/* Table */}
        <div className="rounded-lg border border-border bg-surface overflow-x-auto">
          {/* Header */}
          <div className="grid grid-cols-[160px_1fr_110px_120px_90px_110px_130px_100px_auto] min-w-[1200px] items-center gap-3 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span>Claimed At</span>
            <span>Benefit</span>
            <span>Status</span>
            <span>Deal Type</span>
            <span>Pass Type</span>
            <span>Vendor</span>
            <span>Location</span>
            <span>Resolved At</span>
            <span>Customer</span>
          </div>

          {/* Rows */}
          <div className="divide-y divide-border min-w-[1200px]">
            {isLoading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[160px_1fr_110px_120px_90px_110px_130px_100px_auto] items-center gap-3 px-5 py-3.5">
                  {Array.from({ length: 9 }).map((__, j) => (
                    <div key={j} className="h-3.5 w-full animate-pulse rounded bg-surface-muted" />
                  ))}
                </div>
              ))
            ) : claims.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center text-sm text-muted-fg">
                <ClipboardList size={32} className="opacity-30" />
                <p>No claims recorded yet.</p>
                {hasFilters && (
                  <Button variant="ghost" size="sm" onClick={clearFilters} className="cursor-pointer">
                    Clear filters
                  </Button>
                )}
              </div>
            ) : (
              claims.map((c) => (
                <div
                  key={c.id}
                  className="grid grid-cols-[160px_1fr_110px_120px_90px_110px_130px_100px_auto] items-center gap-3 px-5 py-3.5"
                >
                  {/* Claimed at */}
                  <span className="text-xs text-muted-fg tabular-nums whitespace-nowrap">
                    {formatDateTime(c.created_at)}
                  </span>

                  {/* Benefit title */}
                  <span className="truncate text-sm font-medium text-charcoal">
                    {c.deal_title}
                  </span>

                  {/* Status badge */}
                  <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLE[c.status] ?? "bg-muted text-muted-fg border-border"}`}>
                    {STATUS_LABEL[c.status] ?? c.status}
                  </span>

                  {/* Deal type badge */}
                  <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${DEAL_TYPE_STYLE[c.deal_type] ?? "bg-muted text-muted-fg border-border"}`}>
                    {c.deal_type ?? "—"}
                  </span>

                  {/* Pass type */}
                  <span className="text-xs text-muted-fg whitespace-nowrap">
                    {PASS_TYPE_LABEL[c.pass_type] ?? c.pass_type ?? "—"}
                  </span>

                  {/* Vendor */}
                  <span className="truncate text-xs text-muted-fg">
                    {c.vendor_name ?? <span className="opacity-40">—</span>}
                  </span>

                  {/* Location */}
                  <span className="truncate text-xs text-muted-fg">
                    {c.location_name ?? <span className="opacity-40">—</span>}
                  </span>

                  {/* Resolved at */}
                  <span className="text-xs text-muted-fg tabular-nums whitespace-nowrap">
                    {c.resolved_at ? formatDateTime(c.resolved_at) : <span className="opacity-40">—</span>}
                  </span>

                  {/* Customer */}
                  <div className="text-right">
                    {c.customer_id ? (
                      <button
                        onClick={(e) => openCustomerDetail(c.customer_id, e)}
                        className="text-xs text-charcoal hover:text-primary underline-offset-2 hover:underline cursor-pointer truncate max-w-[120px] block text-right ml-auto"
                        title="View customer detail"
                      >
                        {c.customer_name ?? "View"}
                      </button>
                    ) : (
                      <span className="text-xs text-muted-fg">—</span>
                    )}
                  </div>
                </div>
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

      {/* Customer detail sheet */}
      <CustomerDetailSheet
        customerId={selectedCustomerId}
        open={customerSheetOpen}
        onOpenChange={setCustomerSheetOpen}
      />
    </>
  );
}
