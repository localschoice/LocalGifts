"use client";

/**
 * GiveBusinessesList — the real LocalGifts businesses directory, extracted
 * from `/admin/give/(tabs)/businesses/page.jsx` so it's reusable from a
 * SECOND entry point: direct user request — `/admin/locations` gained a
 * LocalChoice/LocalGifts toggle, and the LocalGifts side needed this real
 * list (search + pagination + city/geocoding/active columns), not the old
 * LocalChoice-shaped list (category + "Add Deal" + a bare active switch).
 * `rowHref` is the only thing that differs between the two call sites.
 */
import { useState } from "react";
import { useUrlParam } from "@/hooks/useUrlParam";
import Link from "next/link";
import { Search, ChevronLeft, ChevronRight, MapPin } from "lucide-react";
import { useGiveBusinesses } from "@/hooks/useGiveBusiness";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ONBOARDING_STATUS_LABEL } from "@/lib/onboardingStatus";

const PAGE_SIZE = 20;

const GEOCODING_STYLE = {
  VALID: "bg-success/10 text-success border-success/20",
  NEEDS_REVIEW: "bg-amber-50 text-amber-700 border-amber-200",
  FAILED: "bg-destructive/10 text-destructive border-destructive/20",
};

/**
 * @param {{ rowHref: (id: string) => string }} props
 */
export default function GiveBusinessesList({ rowHref }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [onboardingStatus, setOnboardingStatus] = useUrlParam("status", ""); // ?status=live from the dashboard

  const { data, isLoading } = useGiveBusinesses({ search: search || undefined, onboarding_status: onboardingStatus || undefined, page, limit: PAGE_SIZE });
  const businesses = data?.businesses ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-72">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-fg" />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search businesses…"
            className="pl-8"
          />
        </div>
        <Select value={onboardingStatus || "all"} onValueChange={(v) => { setOnboardingStatus(v === "all" ? "" : v); setPage(1); }}>
          <SelectTrigger className="w-56 cursor-pointer"><SelectValue placeholder="All onboarding stages" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All onboarding stages</SelectItem>
            {["live", "paid_awaiting_activation", "approved_awaiting_payment", "in_review", "changes_required", "rejected", "draft"].map((st) => (
              <SelectItem key={st} value={st}>{ONBOARDING_STATUS_LABEL[st] ?? st}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border border-border bg-surface">
        <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
          <span>Business</span>
          <span>City</span>
          <span>Geocoding</span>
          <span>Status</span>
        </div>

        <div className="divide-y divide-border">
          {isLoading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 px-5 py-3.5">
                {Array.from({ length: 4 }).map((__, j) => (
                  <div key={j} className="h-3.5 w-full animate-pulse rounded bg-surface-muted" />
                ))}
              </div>
            ))
          ) : businesses.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center text-sm text-muted-fg">
              <MapPin size={32} className="opacity-30" />
              <p>No LocalGifts businesses{search ? " match this search" : ""}.</p>
            </div>
          ) : (
            businesses.map((b) => (
              <Link
                key={b.id}
                href={rowHref(b.id)}
                className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 px-5 py-3.5 hover:bg-surface-muted transition-colors"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-charcoal">{b.name}</p>
                  <p className="truncate text-xs text-muted-fg">{b.category ?? "—"}</p>
                </div>
                <span className="text-xs text-muted-fg">{b.city ?? "—"}</span>
                <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${GEOCODING_STYLE[b.geocoding_status] ?? "bg-muted text-muted-fg border-border"}`}>
                  {b.geocoding_status}
                </span>
                <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${b.active ? "bg-success/10 text-success border-success/20" : "bg-muted text-muted-fg border-border"}`}>
                  {b.active ? "Active" : "Inactive"}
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
            <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
              <ChevronLeft size={15} /> Prev
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
              Next <ChevronRight size={15} />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
