"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, ChevronLeft, ChevronRight } from "lucide-react";
import { usePasses } from "@/hooks/usePasses";
import PageHeader from "@/components/admin/PageHeader";
import PassDetailSheet from "@/components/admin/PassDetailSheet";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate } from "@/utils";

const STATUS_STYLE = {
  Active:  "bg-success/10 text-success border-success/20",
  Expired: "bg-muted text-muted-fg border-border",
  Invalid: "bg-destructive/10 text-destructive border-destructive/20",
};

const PASS_TYPE_LABEL = {
  "3days":   "3 Days",
  "3weeks":  "3 Weeks",
  "3months": "3 Months",
  "1year":   "1 Year",
};

const STATUS_OPTIONS = ["", "Active", "Expired", "Invalid"];
const TYPE_OPTIONS   = ["", "3days", "3weeks", "3months", "1year"];
const PAGE_SIZE      = 20;

export default function PassesPage() {
  const searchParams = useSearchParams();
  const [search, setSearch]       = useState("");
  const [status, setStatus]       = useState(() => searchParams.get("status") ?? "");
  const [passType, setPassType]   = useState("");
  const [page, setPage]           = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [sheetOpen, setSheetOpen]   = useState(false);

  const params = {
    limit: PAGE_SIZE,
    page,
    ...(search   && { search }),
    ...(status   && { status }),
    ...(passType && { pass_type: passType }),
  };

  const { data, isLoading } = usePasses(params);
  const passes   = data?.data  ?? [];
  const total    = data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const openDetail = (id) => {
    setSelectedId(id);
    setSheetOpen(true);
  };

  const handleSearchChange = (e) => {
    setSearch(e.target.value);
    setPage(1);
  };

  const handleStatusChange = (val) => {
    setStatus(val === "all" ? "" : val);
    setPage(1);
  };

  const handleTypeChange = (val) => {
    setPassType(val === "all" ? "" : val);
    setPage(1);
  };

  return (
    <>
      <PageHeader title="Passes" description={`${total} total passes`} />

      <div className="space-y-4 p-6">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-48">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-fg" />
            <Input
              placeholder="Search by pass ID, name or email…"
              value={search}
              onChange={handleSearchChange}
              className="pl-8"
            />
          </div>

          <Select value={status || "all"} onValueChange={handleStatusChange}>
            <SelectTrigger className="w-36 cursor-pointer">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {STATUS_OPTIONS.filter(Boolean).map((s) => (
                <SelectItem key={s} value={s}>{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={passType || "all"} onValueChange={handleTypeChange}>
            <SelectTrigger className="w-36 cursor-pointer">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {TYPE_OPTIONS.filter(Boolean).map((t) => (
                <SelectItem key={t} value={t}>{PASS_TYPE_LABEL[t]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Table */}
        <div className="rounded-lg border border-border bg-surface">
          {/* Header */}
          <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span>Pass ID</span>
            <span className="hidden sm:block">Type</span>
            <span className="hidden sm:block">Created</span>
            <span>Status</span>
          </div>

          {/* Rows */}
          <div className="divide-y divide-border">
            {isLoading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 px-5 py-3.5">
                  <div className="h-3.5 w-28 animate-pulse rounded bg-surface-muted" />
                  <div className="hidden h-3.5 w-16 animate-pulse rounded bg-surface-muted sm:block" />
                  <div className="hidden h-3.5 w-20 animate-pulse rounded bg-surface-muted sm:block" />
                  <div className="h-5 w-14 animate-pulse rounded-full bg-surface-muted" />
                </div>
              ))
            ) : passes.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted-fg">No passes found.</p>
            ) : (
              passes.map((pass) => (
                <button
                  key={pass.id}
                  onClick={() => openDetail(pass.id)}
                  className="grid w-full grid-cols-[1fr_auto_auto_auto] items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-surface-muted cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-sm text-charcoal">{pass.pass_id}</span>
                    {(pass.customer_name || pass.customer_email) && (
                      <p className="truncate text-xs text-muted-fg">
                        {[pass.customer_name, pass.customer_email].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                  <span className="hidden text-xs text-muted-fg sm:block">
                    {PASS_TYPE_LABEL[pass.pass_type] ?? pass.pass_type}
                  </span>
                  <span className="hidden text-xs text-muted-fg sm:block">
                    {formatDate(pass.created_at)}
                  </span>
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[pass.status] ?? STATUS_STYLE.Invalid}`}>
                    {pass.status}
                  </span>
                </button>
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

      {/* Detail sheet */}
      <PassDetailSheet
        passId={selectedId}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
      />
    </>
  );
}
