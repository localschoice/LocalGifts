import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

// Client review 28-10: wherever admin shows a date it also shows the exact time.
// A plain calendar date ("2026-10-27", e.g. a holiday) has no time to show, so it
// stays date-only. Times are always Amsterdam time, whatever the browser's timezone.
export const ADMIN_TIME_ZONE = "Europe/Amsterdam";
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_PARTS = { day: "numeric", month: "short", year: "numeric", timeZone: ADMIN_TIME_ZONE };

/** For a value that is stored as a timestamp but only ever chosen as a day (e.g. a date picker). */
export function formatDateOnly(iso, locale = "en-NL") {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(locale, DATE_PARTS);
}

export function formatDate(iso, locale = "en-NL") {
  if (!iso) return "—";
  if (DATE_ONLY.test(String(iso))) return formatDateOnly(iso, locale);
  return new Date(iso).toLocaleString(locale, { ...DATE_PARTS, hour: "2-digit", minute: "2-digit" });
}

export const formatDateTime = formatDate;

export function formatCurrency(amount, currency = "EUR") {
  return new Intl.NumberFormat("nl-NL", { style: "currency", currency }).format(
    amount / 100
  );
}
