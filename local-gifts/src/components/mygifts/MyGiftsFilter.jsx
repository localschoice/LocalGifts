'use client';

/**
 * My Gifts brief 10 Nov 2026 (point 4): Received and Purchased share one filter family - Actief / Active, Gebruikt / Used, Alles / All.
 * The choice is kept per tab for the session, so switching tabs, language or coming back from a Gift keeps it (no reset).
 */
import { useState } from 'react';
import { useLocalization } from '@/providers/LocalizationProvider';

export const MY_GIFTS_FILTERS = ['active', 'used', 'all'];
const storageKey = (tab) => `lg.mygifts.filter.${tab}`;

function readFilter(tab) {
  try {
    const v = typeof window !== 'undefined' ? window.sessionStorage.getItem(storageKey(tab)) : null;
    return MY_GIFTS_FILTERS.includes(v) ? v : 'active';
  } catch {
    return 'active';
  }
}

export function useMyGiftsFilter(tab) {
  const [filter, setFilterState] = useState(() => readFilter(tab));
  const setFilter = (next) => {
    setFilterState(next);
    try { window.sessionStorage.setItem(storageKey(tab), next); } catch { /* private mode: the choice just isn't remembered */ }
  };
  return [filter, setFilter];
}

export function MyGiftsFilterChips({ value, onChange }) {
  const { t } = useLocalization();
  const LABELS = { active: t('mygifts.filter.active', 'Active'), used: t('mygifts.filter.used', 'Used'), all: t('mygifts.filter.all', 'All') };
  return (
    <div role="radiogroup" aria-label={t('mygifts.filter.label', 'Show')} className="mb-2 inline-flex gap-1 rounded-full bg-muted p-1 text-sm font-semibold" data-testid="mygifts-filter">
      {MY_GIFTS_FILTERS.map((key) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => onChange(key)}
          data-testid={`mygifts-filter-${key}`}
          className={`min-h-9 rounded-full px-4 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
            value === key ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {LABELS[key]}
        </button>
      ))}
    </div>
  );
}
