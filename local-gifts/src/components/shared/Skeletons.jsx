import { Skeleton } from '@/components/ui/skeleton';

/** Matches the real Gifts-list card shape (image + name/subtitle + price/badge). */
export function GiftListSkeleton({ rows = 4 }) {
  return (
    <div className="flex flex-col gap-2.5 p-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-2xl bg-card p-3 shadow-sm ring-1 ring-black/5">
          <Skeleton className="size-14 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-3/4 rounded-full" />
            <Skeleton className="h-3 w-1/2 rounded-full" />
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <Skeleton className="h-4 w-12 rounded-full" />
            <Skeleton className="h-4 w-14 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Matches the real Gift Detail page's image/stats/details shape. */
export function GiftDetailSkeleton() {
  return (
    <div className="p-4">
      <Skeleton className="h-36 w-full rounded-lg" />
      <div className="mt-3 flex items-center justify-between">
        <div className="space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-20 rounded-full" />
        </div>
        <Skeleton className="h-6 w-16" />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-14 rounded-lg" />
        ))}
      </div>
      <div className="mt-5 space-y-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    </div>
  );
}

/** TASK 13 — matches the Sales list's summary card + row shape. */
export function SalesListSkeleton({ rows = 4 }) {
  return (
    <div className="flex flex-col gap-3 p-4">
      <Skeleton className="h-20 w-full rounded-lg" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center justify-between rounded-lg border border-border bg-card p-3">
            <div className="space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-20" />
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <Skeleton className="h-4 w-12" />
              <Skeleton className="h-4 w-16 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** TASK 13 — matches the Sale Detail page's stat rows + action buttons shape. */
export function SaleDetailSkeleton() {
  return (
    <div className="p-4">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-20 rounded-full" />
        </div>
        <Skeleton className="h-6 w-16" />
      </div>
      <div className="mt-5 space-y-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
      <div className="mt-5 space-y-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    </div>
  );
}

/** Generic form-field skeleton — used by wizard steps while the location/edit data resolves. */
export function FormSkeleton({ fields = 4 }) {
  return (
    <div className="flex flex-col gap-5 p-4">
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-1.5">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-9 w-full" />
        </div>
      ))}
    </div>
  );
}

/**
 * Matches more/reviews's summary card + review card shape — the Reviews
 * page previously had no skeleton at all (plain "Loading…" text).
 */
export function ReviewsListSkeleton({ rows = 3 }) {
  return (
    <div className="space-y-2 p-4">
      <div className="mb-2 flex items-center justify-between rounded-lg border border-border bg-card p-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-10" />
          <Skeleton className="h-3 w-20" />
        </div>
        <div className="space-y-2">
          <Skeleton className="ml-auto h-7 w-10" />
          <Skeleton className="ml-auto h-3 w-16" />
        </div>
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="space-y-2 rounded-lg border border-border bg-card p-4">
          <div className="flex items-center justify-between">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-16" />
          </div>
          <Skeleton className="h-3 w-24" />
        </div>
      ))}
    </div>
  );
}

/** A single stat/summary card — used by more/payouts's "Next payout" section. */
export function StatCardSkeleton() {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <Skeleton className="h-6 w-24" />
      <Skeleton className="mt-2 h-3 w-40" />
    </div>
  );
}

/**
 * Matches more.index's nav-menu shape (icon + label + chevron rows) — that
 * page previously showed no loading state at all while `useSession()`
 * resolved, so the Owner-only "Team & security" row would pop in/out with
 * a visible layout shift instead of settling in place.
 */
export function MenuListSkeleton({ rows = 7 }) {
  return (
    <div className="p-4">
      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3.5">
            <Skeleton className="size-4.5 shrink-0 rounded" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="size-4 shrink-0 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * A short bordered-row list — used by more/payouts's "Recent payouts" and
 * more/team's "Team members" sections while their own (secondary, after
 * the page's own FormSkeleton-covered first load) data resolves.
 */
export function ListRowsSkeleton({ rows = 3 }) {
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-card">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-20" />
          </div>
          <Skeleton className="h-5 w-14 shrink-0 rounded-full" />
        </li>
      ))}
    </ul>
  );
}

/** Matches the real My Gifts card shape (horizontal layout with progress bar). */
export function MyGiftsListSkeleton({ rows = 4 }) {
  return (
    <div className="mt-3 grid gap-3 lg:grid-cols-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-3 overflow-hidden rounded-2xl bg-background p-2.5 shadow-sm ring-1 ring-black/5">
          <Skeleton className="size-24 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2 py-1">
            <Skeleton className="h-4 w-3/4 rounded-full" />
            <Skeleton className="h-3 w-1/2 rounded-full" />
            <div className="space-y-1.5 pt-2">
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-1.5 w-full rounded-full" />
            </div>
            <Skeleton className="mt-2 h-3 w-32 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Matches the real Given Gifts card shape (horizontal layout with badges). */
export function GivenListSkeleton({ rows = 4 }) {
  return (
    <div className="mt-3 grid gap-3 lg:grid-cols-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-3 overflow-hidden rounded-2xl bg-background p-2.5 shadow-sm ring-1 ring-black/5">
          <Skeleton className="size-24 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2 py-1">
            <Skeleton className="h-4 w-16 rounded-full" />
            <Skeleton className="h-4 w-3/4 rounded-full" />
            <Skeleton className="h-3 w-1/2 rounded-full" />
            <Skeleton className="h-3 w-1/3 rounded-full" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Matches the real Favorites grid shape. */
export function FavoritesListSkeleton({ rows = 4 }) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="aspect-square w-full rounded-xl" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}

