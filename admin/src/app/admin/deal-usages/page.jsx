"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Gift } from "lucide-react";
import { useDealUsages } from "@/hooks/useDealUsages";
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

const PAGE_SIZE = 20;

const DEAL_TYPE_STYLE = {
  "Direct Benefit": "bg-gold/10 text-gold border-gold/20",
  "Loyalty Reward":  "bg-blue-50 text-blue-600 border-blue-200",
  "Spend & Unlock":  "bg-purple-50 text-purple-600 border-purple-200",
};

const PASS_TYPE_LABEL = {
  "3days":   "3 Days",
  "3weeks":  "3 Weeks",
  "3months": "3 Months",
  "1year":   "1 Year",
};

const DEAL_TYPE_OPTIONS = ["Direct Benefit", "Loyalty Reward", "Spend & Unlock"];

export default function DealUsagesPage() {
  const [dealType, setDealType] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo,   setDateTo]   = useState("");
  const [page,     setPage]     = useState(1);

  const [customerSheetOpen,  setCustomerSheetOpen]  = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);

  const params = {
    limit: PAGE_SIZE,
    page,
    ...(dealType && { deal_type: dealType }),
    ...(dateFrom && { date_from: new Date(dateFrom).toISOString() }),
    ...(dateTo   && { date_to:   new Date(dateTo + "T23:59:59").toISOString() }),
  };

  const { data, isLoading } = useDealUsages(params);
  const usages  = data?.data  ?? [];
  const total   = data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const handleTypeChange = (val) => { setDealType(val === "all" ? "" : val); setPage(1); };
  const handleDateFrom   = (e)   => { setDateFrom(e.target.value); setPage(1); };
  const handleDateTo     = (e)   => { setDateTo(e.target.value); setPage(1); };

  const clearFilters = () => { setDealType(""); setDateFrom(""); setDateTo(""); setPage(1); };
  const hasFilters   = dealType || dateFrom || dateTo;

  const openCustomerDetail = (customerId, e) => {
    e.stopPropagation();
    setSelectedCustomerId(customerId);
    setCustomerSheetOpen(true);
  };

  return (
    <>
      <PageHeader
        title="Benefit Usage"
        description={`${total} benefit${total !== 1 ? "s" : ""} recorded`}
      />

      <div className="space-y-4 p-6">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
          <Select value={dealType || "all"} onValueChange={handleTypeChange}>
            <SelectTrigger className="w-44 cursor-pointer">
              <SelectValue placeholder="All benefit types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All benefit types</SelectItem>
              {DEAL_TYPE_OPTIONS.map((t) => (
                <SelectItem key={t} value={t}>{t}</SelectItem>
              ))}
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
          <div className="grid grid-cols-[160px_1fr_120px_80px_110px_130px_110px_auto] min-w-[1100px] items-center gap-3 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span>Date / Time</span>
            <span>Benefit</span>
            <span>Type</span>
            <span>Pass Type</span>
            <span>Vendor</span>
            <span>Location</span>
            <span>Device</span>
            <span>Customer</span>
          </div>

          {/* Rows */}
          <div className="divide-y divide-border min-w-[1100px]">
            {isLoading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[160px_1fr_120px_80px_110px_130px_110px_auto] items-center gap-3 px-5 py-3.5">
                  {Array.from({ length: 8 }).map((__, j) => (
                    <div key={j} className="h-3.5 w-full animate-pulse rounded bg-surface-muted" />
                  ))}
                </div>
              ))
            ) : usages.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center text-sm text-muted-fg">
                <Gift size={32} className="opacity-30" />
                <p>No benefit usage recorded yet.</p>
                {hasFilters && (
                  <Button variant="ghost" size="sm" onClick={clearFilters} className="cursor-pointer">
                    Clear filters
                  </Button>
                )}
              </div>
            ) : (
              usages.map((u) => (
                <div
                  key={u.id}
                  className="grid grid-cols-[160px_1fr_120px_80px_110px_130px_110px_auto] items-center gap-3 px-5 py-3.5"
                >
                  {/* Date / Time */}
                  <span className="text-xs text-muted-fg tabular-nums whitespace-nowrap">
                    {formatDateTime(u.used_at)}
                  </span>

                  {/* Benefit name */}
                  <span className="truncate text-sm font-medium text-charcoal">
                    {u.deal_title}
                  </span>

                  {/* Deal type badge */}
                  <span
                    className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${DEAL_TYPE_STYLE[u.deal_type] ?? "bg-muted text-muted-fg border-border"}`}
                  >
                    {u.deal_type ?? "—"}
                  </span>

                  {/* Pass type */}
                  <span className="text-xs text-muted-fg whitespace-nowrap">
                    {PASS_TYPE_LABEL[u.pass_type] ?? u.pass_type ?? "—"}
                  </span>

                  {/* Vendor */}
                  <span className="truncate text-xs text-muted-fg">
                    {u.vendor_name ?? <span className="opacity-40">—</span>}
                  </span>

                  {/* Location */}
                  <span className="truncate text-xs text-muted-fg">
                    {u.location_name ?? <span className="opacity-40">—</span>}
                  </span>

                  {/* Device */}
                  <span className="truncate text-xs text-muted-fg">
                    {u.device ?? <span className="opacity-40">—</span>}
                  </span>

                  {/* Customer */}
                  <div className="text-right">
                    {u.customer_id ? (
                      <button
                        onClick={(e) => openCustomerDetail(u.customer_id, e)}
                        className="text-xs text-charcoal hover:text-primary underline-offset-2 hover:underline cursor-pointer truncate max-w-[120px] block text-right ml-auto"
                        title="View customer detail"
                      >
                        {u.customer_name ?? "View"}
                      </button>
                    ) : (
                      <span className="text-xs text-muted-fg">
                        {u.customer_name ?? "—"}
                      </span>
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
            <span>Page {page} of {lastPage}</span>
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
                onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
                disabled={page === lastPage}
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
