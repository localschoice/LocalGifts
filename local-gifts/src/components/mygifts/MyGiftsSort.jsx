'use client';

/**
 * #68 (client 19 Nov 2026): one compact "Sorteren" dropdown on My Gifts. Sorts only the list already shown (current tab + filter), so
 * tabs, filters, cards and data are untouched. The choice is kept for the session per tab (back navigation keeps it).
 *   newest   date received (Received tab: delivered_at, else created_at) / bought (Purchased: created_at), newest first - the default
 *   oldest   the same date, oldest first
 *   expiry   nearest valid expiry first; already expired and undated Gifts last
 *   value    original face value (never the remaining balance), highest first
 * Ties always fall back to date (newest first), then id, so the order is stable.
 */
import { useState } from 'react';
import { ArrowUpDown } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

export const MY_GIFTS_SORTS = ['newest', 'oldest', 'expiry', 'value'];
const storageKey = (tab) => `lg-mygifts-sort:${tab}`;

function readSort(tab) {
  try {
    const v = window.sessionStorage.getItem(storageKey(tab));
    return MY_GIFTS_SORTS.includes(v) ? v : 'newest';
  } catch { return 'newest'; }
}

export function useMyGiftsSort(tab) {
  const [sort, setSortState] = useState(() => (typeof window === 'undefined' ? 'newest' : readSort(tab)));
  const setSort = (next) => {
    setSortState(next);
    try { window.sessionStorage.setItem(storageKey(tab), next); } catch { /* private mode: not remembered */ }
  };
  return [sort, setSort];
}

const time = (v) => { const n = v ? new Date(v).getTime() : NaN; return Number.isFinite(n) ? n : null; };
export const itemDate = (item, tab) => time(tab === 'received' ? (item.delivered_at ?? item.created_at) : item.created_at) ?? 0;
export const itemFaceValue = (item) => item.value_cents ?? item.reference_value_cents ?? item.amount_cents ?? item.price_paid_cents ?? 0;

/** Returns a new, sorted array. `now` is injectable for tests. */
export function sortMyGifts(items, sort, tab, now = Date.now()) {
  const byDateDesc = (a, b) => itemDate(b, tab) - itemDate(a, tab) || String(a.id).localeCompare(String(b.id));
  const rank = (item) => { const e = time(item.expires_at); return e != null && e >= now ? e : null; };
  const cmp = {
    newest: byDateDesc,
    oldest: (a, b) => itemDate(a, tab) - itemDate(b, tab) || String(a.id).localeCompare(String(b.id)),
    expiry: (a, b) => {
      const ea = rank(a); const eb = rank(b);
      if (ea != null && eb != null) return ea - eb || byDateDesc(a, b);
      if (ea != null) return -1;
      if (eb != null) return 1;
      return byDateDesc(a, b);
    },
    value: (a, b) => itemFaceValue(b) - itemFaceValue(a) || byDateDesc(a, b),
  }[sort] ?? byDateDesc;
  return [...items].sort(cmp);
}

export function MyGiftsSortSelect({ value, onChange }) {
  const { t } = useLocalization();
  const labels = {
    newest: t('mygifts.sort.newest', 'Newest first'),
    oldest: t('mygifts.sort.oldest', 'Oldest first'),
    expiry: t('mygifts.sort.expiry', 'Expiring soon'),
    value: t('mygifts.sort.value', 'Highest value'),
  };
  return (
    <label className="mb-2 inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background pl-3 pr-1 text-sm font-semibold text-navy focus-within:ring-2 focus-within:ring-primary">
      <ArrowUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="sr-only">{t('mygifts.sort.label', 'Sort')}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        data-testid="mygifts-sort"
        aria-label={t('mygifts.sort.label', 'Sort')}
        className="h-full cursor-pointer appearance-none rounded-full bg-transparent pr-2 outline-none"
      >
        {MY_GIFTS_SORTS.map((key) => <option key={key} value={key}>{labels[key]}</option>)}
      </select>
    </label>
  );
}
