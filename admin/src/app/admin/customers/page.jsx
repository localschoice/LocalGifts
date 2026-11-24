"use client";

import { useState } from "react";
import { Search, ChevronLeft, ChevronRight } from "lucide-react";
import { useCustomers } from "@/hooks/useCustomers";
import PageHeader from "@/components/admin/PageHeader";
import CustomerDetailSheet from "@/components/admin/CustomerDetailSheet";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/utils";

const PAGE_SIZE = 20;

export default function CustomersPage() {
  const [search, setSearch]       = useState("");
  const [page, setPage]           = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [sheetOpen, setSheetOpen]   = useState(false);

  const params = {
    limit: PAGE_SIZE,
    page,
    ...(search && { search }),
  };

  const { data, isLoading } = useCustomers(params);
  const customers = data?.data  ?? [];
  const total     = data?.total ?? 0;
  const lastPage  = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const openDetail = (id) => {
    setSelectedId(id);
    setSheetOpen(true);
  };

  const handleSearchChange = (e) => {
    setSearch(e.target.value);
    setPage(1);
  };

  return (
    <>
      <PageHeader title="Customers" description={`${total} registered customers`} />

      <div className="space-y-4 p-6">
        {/* Search */}
        <div className="relative max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-fg" />
          <Input
            placeholder="Search by name or email…"
            value={search}
            onChange={handleSearchChange}
            className="pl-8"
          />
        </div>

        {/* Table */}
        <div className="rounded-lg border border-border bg-surface">
          {/* Header */}
          <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span>Customer</span>
            <span className="hidden sm:block">Referrals</span>
            <span className="hidden sm:block">Credit</span>
            <span className="hidden sm:block">Joined</span>
          </div>

          {/* Rows */}
          <div className="divide-y divide-border">
            {isLoading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 px-5 py-4">
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-32 animate-pulse rounded bg-surface-muted" />
                    <div className="h-3 w-44 animate-pulse rounded bg-surface-muted" />
                  </div>
                  <div className="hidden h-3.5 w-6 animate-pulse rounded bg-surface-muted sm:block" />
                  <div className="hidden h-3.5 w-12 animate-pulse rounded bg-surface-muted sm:block" />
                  <div className="hidden h-3.5 w-20 animate-pulse rounded bg-surface-muted sm:block" />
                </div>
              ))
            ) : customers.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted-fg">No customers found.</p>
            ) : (
              customers.map((customer) => (
                <button
                  key={customer.id}
                  onClick={() => openDetail(customer.id)}
                  className="grid w-full grid-cols-[1fr_auto_auto_auto] items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-muted cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-charcoal">{customer.name}</p>
                    <p className="truncate text-xs text-muted-fg">{customer.email}</p>
                  </div>
                  <span className="hidden text-sm text-charcoal sm:block">
                    {customer.total_referrals}
                  </span>
                  <span className="hidden text-xs text-muted-fg sm:block">
                    €{(customer.total_credit_cents / 100).toFixed(2)}
                  </span>
                  <span className="hidden text-xs text-muted-fg sm:block">
                    {formatDate(customer.created_at)}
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
                <ChevronLeft size={15} /> Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
                disabled={page === lastPage}
                className="cursor-pointer"
              >
                Next <ChevronRight size={15} />
              </Button>
            </div>
          </div>
        )}
      </div>

      <CustomerDetailSheet
        customerId={selectedId}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
      />
    </>
  );
}
