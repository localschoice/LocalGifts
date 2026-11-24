"use client";

/**
 * Give Admin — Gifts directory (direct user request). A real browse/search
 * entry point into Gift Detail, living inside the Give section's own nav —
 * replaces the "Give →" link that used to be bolted onto `/admin/lg`'s
 * Gift Templates tab (track 02 TASK 6's own nav-gap fix; removed from that
 * page now that this exists). Deliberately lean — a directory, not a
 * second Match Preview; the real Gift Detail page already computes the
 * full derived eligibility.
 */
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search, ChevronLeft, ChevronRight, Gift as GiftIcon } from "lucide-react";
import { useGiveGifts } from "@/hooks/useGiveGift";
import { getAdminBasePath } from "@/lib/adminPortal";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const PAGE_SIZE = 20;

const STATUS_STYLE = {
  draft: "bg-muted text-muted-fg border-border",
  published: "bg-success/10 text-success border-success/20",
  paused: "bg-gold/10 text-gold border-gold/30",
};

export default function GiveGiftsPage() {
  const giveBase = getAdminBasePath(usePathname()) + "/give";
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const { data, isLoading } = useGiveGifts({ search: search || undefined, page, limit: PAGE_SIZE });
  const gifts = data?.gifts ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="relative w-72">
        <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-fg" />
        <Input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search gifts…"
          className="pl-8"
        />
      </div>

      <div className="rounded-lg border border-border bg-surface">
        <div className="grid grid-cols-[1fr_1fr_auto_auto] items-center gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
          <span>Gift</span>
          <span>Business</span>
          <span>Category</span>
          <span>Status</span>
        </div>

        <div className="divide-y divide-border">
          {isLoading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto_auto] items-center gap-4 px-5 py-3.5">
                {Array.from({ length: 4 }).map((__, j) => (
                  <div key={j} className="h-3.5 w-full animate-pulse rounded bg-surface-muted" />
                ))}
              </div>
            ))
          ) : gifts.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center text-sm text-muted-fg">
              <GiftIcon size={32} className="opacity-30" />
              <p>No gifts{search ? " match this search" : ""}.</p>
            </div>
          ) : (
            gifts.map((g) => (
              <Link
                key={g.id}
                href={`${giveBase}/gifts/${g.id}`}
                className="grid grid-cols-[1fr_1fr_auto_auto] items-center gap-4 px-5 py-3.5 hover:bg-surface-muted transition-colors"
              >
                <span className="truncate text-sm font-medium text-charcoal">{g.title_en || g.title_nl}</span>
                <span className="truncate text-xs text-muted-fg">{g.business_name ?? "—"}</span>
                <span className="text-xs text-muted-fg">{g.category ?? "—"}</span>
                <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[g.status] ?? "bg-muted text-muted-fg border-border"}`}>
                  {g.status}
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
