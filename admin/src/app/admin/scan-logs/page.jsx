"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, ScanLine } from "lucide-react";
import { useScanLogs } from "@/hooks/useScanLogs";
import PageHeader from "@/components/admin/PageHeader";
import PassDetailSheet from "@/components/admin/PassDetailSheet";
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

const RESULT_STYLE = {
  Active:         "bg-success/10 text-success border-success/20",
  Expired:        "bg-muted text-muted-fg border-border",
  Invalid:        "bg-destructive/10 text-destructive border-destructive/20",
  AlreadyScanned: "bg-warning/10 text-warning border-warning/20",
  WrongVendor:    "bg-warning/10 text-warning border-warning/20",
  NotFound:       "bg-destructive/10 text-destructive border-destructive/20",
};

const RESULT_LABEL = {
  Active:         "Valid",
  Expired:        "Expired",
  Invalid:        "Revoked",
  AlreadyScanned: "Already Scanned",
  WrongVendor:    "Wrong Vendor",
  NotFound:       "Not Found",
};

const PASS_TYPE_LABEL = {
  "3days":   "3 Days",
  "3weeks":  "3 Weeks",
  "3months": "3 Months",
  "1year":   "1 Year",
};

const RESULT_OPTIONS = ["Active", "Expired", "Invalid", "AlreadyScanned", "WrongVendor", "NotFound"];
const TYPE_OPTIONS   = ["3days", "3weeks", "3months", "1year"];

export default function ScanLogsPage() {
  const [result,   setResult]   = useState("");
  const [passType, setPassType] = useState("");
  const [source,   setSource]   = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo,   setDateTo]   = useState("");
  const [page,     setPage]     = useState(1);

  const [passSheetOpen,     setPassSheetOpen]     = useState(false);
  const [selectedPassUuid,  setSelectedPassUuid]  = useState(null);
  const [customerSheetOpen, setCustomerSheetOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);

  const params = {
    limit: PAGE_SIZE,
    page,
    ...(result   && { result }),
    ...(passType && { pass_type: passType }),
    ...(source   && { source }),
    ...(dateFrom && { date_from: new Date(dateFrom).toISOString() }),
    ...(dateTo   && { date_to:   new Date(dateTo + "T23:59:59").toISOString() }),
  };

  const { data, isLoading } = useScanLogs(params);
  const logs     = data?.data  ?? [];
  const total    = data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const handleResultChange = (val) => { setResult(val === "all" ? "" : val); setPage(1); };
  const handleTypeChange   = (val) => { setPassType(val === "all" ? "" : val); setPage(1); };
  const handleSourceChange = (val) => { setSource(val === "all" ? "" : val); setPage(1); };
  const handleDateFrom     = (e)   => { setDateFrom(e.target.value); setPage(1); };
  const handleDateTo       = (e)   => { setDateTo(e.target.value); setPage(1); };

  const openPassDetail = (passUuid, e) => {
    e.stopPropagation();
    setSelectedPassUuid(passUuid);
    setPassSheetOpen(true);
  };

  const openCustomerDetail = (customerId, e) => {
    e.stopPropagation();
    setSelectedCustomerId(customerId);
    setCustomerSheetOpen(true);
  };

  const clearFilters = () => {
    setResult(""); setPassType(""); setSource(""); setDateFrom(""); setDateTo(""); setPage(1);
  };

  const hasFilters = result || passType || source || dateFrom || dateTo;

  return (
    <>
      <PageHeader
        title="Scan Logs"
        description={`${total} scan${total !== 1 ? "s" : ""} recorded`}
      />

      <div className="space-y-4 p-6">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
          <Select value={result || "all"} onValueChange={handleResultChange}>
            <SelectTrigger className="w-40 cursor-pointer">
              <SelectValue placeholder="All results" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All results</SelectItem>
              {RESULT_OPTIONS.map((r) => (
                <SelectItem key={r} value={r}>{RESULT_LABEL[r] ?? r}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={passType || "all"} onValueChange={handleTypeChange}>
            <SelectTrigger className="w-36 cursor-pointer">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {TYPE_OPTIONS.map((t) => (
                <SelectItem key={t} value={t}>{PASS_TYPE_LABEL[t]}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={source || "all"} onValueChange={handleSourceChange}>
            <SelectTrigger className="w-36 cursor-pointer">
              <SelectValue placeholder="All sources" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sources</SelectItem>
              <SelectItem value="vendor">Vendor scan</SelectItem>
              <SelectItem value="anonymous">Anonymous</SelectItem>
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
          <div className="grid grid-cols-[160px_1fr_80px_80px_110px_130px_1fr_auto] min-w-[1100px] items-center gap-3 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span>Date / Time</span>
            <span>Pass</span>
            <span>Type</span>
            <span>Result</span>
            <span>Vendor</span>
            <span>Location</span>
            <span>Device / Reason</span>
            <span>Customer</span>
          </div>

          {/* Rows */}
          <div className="divide-y divide-border min-w-[1100px]">
            {isLoading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[160px_1fr_80px_80px_110px_130px_1fr_auto] items-center gap-3 px-5 py-3.5">
                  {Array.from({ length: 8 }).map((__, j) => (
                    <div key={j} className="h-3.5 w-full animate-pulse rounded bg-surface-muted" />
                  ))}
                </div>
              ))
            ) : logs.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center text-sm text-muted-fg">
                <ScanLine size={32} className="opacity-30" />
                <p>No scan logs found.</p>
                {hasFilters && (
                  <Button variant="ghost" size="sm" onClick={clearFilters} className="cursor-pointer">
                    Clear filters
                  </Button>
                )}
              </div>
            ) : (
              logs.map((log) => (
                <div
                  key={log.id}
                  className="grid grid-cols-[160px_1fr_80px_80px_110px_130px_1fr_auto] items-center gap-3 px-5 py-3.5"
                >
                  {/* Date / Time */}
                  <span className="text-xs text-muted-fg tabular-nums whitespace-nowrap">
                    {formatDateTime(log.scanned_at)}
                  </span>

                  {/* Pass ID */}
                  <div className="min-w-0">
                    {log.pass_uuid ? (
                      <button
                        onClick={(e) => openPassDetail(log.pass_uuid, e)}
                        className="font-mono text-sm text-charcoal hover:text-primary underline-offset-2 hover:underline cursor-pointer truncate block"
                        title="View pass detail"
                      >
                        {log.pass_public_id ?? log.pass_uuid.slice(0, 8) + "…"}
                      </button>
                    ) : (
                      <span className="font-mono text-sm text-muted-fg">—</span>
                    )}
                  </div>

                  {/* Pass Type */}
                  <span className="text-xs text-muted-fg whitespace-nowrap">
                    {PASS_TYPE_LABEL[log.pass_type] ?? log.pass_type ?? "—"}
                  </span>

                  {/* Result badge */}
                  <span
                    className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${RESULT_STYLE[log.result] ?? RESULT_STYLE.Invalid}`}
                  >
                    {RESULT_LABEL[log.result] ?? log.result}
                  </span>

                  {/* Vendor / Location — grouped so anonymous shows as one badge */}
                  {log.vendor_name || log.location_name ? (
                    <>
                      <span className="truncate text-xs font-medium text-charcoal">
                        {log.vendor_name ?? <span className="text-muted-fg">—</span>}
                      </span>
                      <span className="truncate text-xs text-muted-fg">
                        {log.location_name ?? <span className="opacity-40">—</span>}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="w-fit inline-flex items-center rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[10px] text-muted-fg">
                        Anonymous
                      </span>
                      <span />
                    </>
                  )}

                  {/* Device / Reason */}
                  <div className="min-w-0">
                    {log.device && (
                      <span className="block truncate text-xs text-charcoal">{log.device}</span>
                    )}
                    {log.reason && (
                      <span className="block truncate text-xs text-muted-fg">{log.reason}</span>
                    )}
                    {!log.device && !log.reason && (
                      <span className="text-xs opacity-40">—</span>
                    )}
                  </div>

                  {/* Customer */}
                  <div className="text-right">
                    {log.customer_id ? (
                      <button
                        onClick={(e) => openCustomerDetail(log.customer_id, e)}
                        className="text-xs text-charcoal hover:text-primary underline-offset-2 hover:underline cursor-pointer truncate max-w-[120px] block text-right ml-auto"
                        title="View customer detail"
                      >
                        {log.customer_name ?? "View"}
                      </button>
                    ) : (
                      <span className="text-xs text-muted-fg">
                        {log.customer_name ?? "—"}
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

      {/* Pass detail sheet */}
      <PassDetailSheet
        passId={selectedPassUuid}
        open={passSheetOpen}
        onOpenChange={setPassSheetOpen}
      />

      {/* Customer detail sheet */}
      <CustomerDetailSheet
        customerId={selectedCustomerId}
        open={customerSheetOpen}
        onOpenChange={setCustomerSheetOpen}
      />
    </>
  );
}
