"use client";

/**
 * LG.pdf point 4 (30 Nov 2026): warns Admin when an occasion whose date is entered per year (lunar / announced, e.g. Suikerfeest, Diwali,
 * Burendag) has no date for this year or - from 1 September - next year, so it does not silently drop out of customers' calendars.
 * Rule-based dates (fixed, Easter-based, nth weekday) never need input and are never listed. Renders nothing when all dates are set.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarX2 } from "lucide-react";
import { useCalendarDateGaps } from "@/hooks/useGiftCalendarHolidays";

export default function CalendarDateGapsBanner({ showLink = true }) {
  const { data } = useCalendarDateGaps();
  const pathname = usePathname() ?? "";
  if (!data?.items?.length) return null;
  const base = pathname.startsWith("/lg-admin") ? "/lg-admin" : "/admin";
  const years = data.checked_years.join(" + ");
  return (
    <div role="status" className="rounded-lg border border-gold/50 bg-gold/10 p-4" data-testid="calendar-date-gaps">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <CalendarX2 size={18} className="mt-0.5 shrink-0 text-charcoal" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-semibold text-charcoal">{`Gift Calendar: ${data.items.length} occasion${data.items.length === 1 ? "" : "s"} without a date`}</p>
            <p className="text-xs text-muted-fg">{`These occasions get their date per year. Without one they do not appear in customers' calendars (checked: ${years}).`}</p>
          </div>
        </div>
        {showLink && (
          <Link href={`${base}/calendar-holidays`} className="shrink-0 text-sm font-medium text-charcoal underline-offset-2 hover:underline" data-testid="calendar-date-gaps-link">
            Add the dates
          </Link>
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-2 pl-0 sm:pl-8">
        {data.items.map((item) => (
          <li key={item.id} className="rounded-full border border-border bg-surface px-2.5 py-1 text-xs text-charcoal" data-testid="calendar-date-gaps-item">
            <span data-no-translate>{item.name_nl}{item.name_en && item.name_en !== item.name_nl ? ` (${item.name_en})` : ""}</span>
            <span className="text-muted-fg">{` · ${item.missing_years.join(", ")}`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
