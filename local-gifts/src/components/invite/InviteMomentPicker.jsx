'use client';

/**
 * Invite V1 01 "Moment kiezen": the nine suggestions from the central format library (featured, in the brief's order) as tiles, more
 * moments through search (labels and tags, NL + EN). Choosing a tile selects it; "Volgende" opens the editor with that format. No AI.
 */
import { useMemo, useState } from 'react';
import { Check, ChevronRight, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatLabel } from '@/lib/invite/model';

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function Tile({ format, locale, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(format.key)}
      aria-pressed={selected}
      className={`relative flex flex-col overflow-hidden rounded-2xl border text-left transition-[border-color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${selected ? 'border-primary shadow-[0_0_0_1px_var(--color-primary)]' : 'border-border'}`}
      data-testid={`invite-moment-${format.key}`}
    >
      <span className="theme-light flex aspect-[4/3] items-center justify-center text-[34px]" style={{ backgroundColor: format.bg_color }} aria-hidden="true">{format.emoji}</span>
      <span className="bg-card px-2 py-2 text-center text-[13px] font-semibold leading-tight text-card-foreground">{formatLabel(format, locale)}</span>
      {selected && <span className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-4" aria-hidden="true" /></span>}
    </button>
  );
}

/** `footer` (V9 checkout, 3 Dec 2026): replaces the sticky Next button; the Gift checkout renders its own actions below the picker. */
export function InviteMomentPicker({ formats, loading, error, onRetry, locale, t, selectedKey, onSelect, onNext, footer, title, text }) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const featured = useMemo(() => (formats ?? []).filter((f) => f.featured).slice(0, 9), [formats]);
  const results = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return [];
    return (formats ?? []).filter((f) => [f.label_nl, f.label_en, ...(f.tags ?? [])].some((x) => norm(x).includes(q)));
  }, [formats, query]);
  const selectedOther = selectedKey && !featured.some((f) => f.key === selectedKey) ? (formats ?? []).find((f) => f.key === selectedKey) : null;

  return (
    <div className="flex flex-1 flex-col" data-testid="invite-moment">
      <h2 className="text-2xl font-extrabold leading-tight">{title ?? t('inv.moment.title', 'Which moment?')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{text ?? t('inv.moment.text', 'Choose a moment and make it your own.')}</p>

      {loading ? (
        <div className="mt-4 grid grid-cols-3 gap-2.5">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="aspect-[4/4] rounded-2xl" />)}</div>
      ) : error ? (
        <div className="mt-6 flex flex-col items-center gap-3 text-center" data-testid="invite-moment-error">
          <p className="text-sm">{t('inv.manage.failed', 'Something went wrong. Please try again.')}</p>
          <Button variant="outline" className="rounded-full" onClick={onRetry}>{t('inv.guest.retry', 'Try again')}</Button>
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-3" data-testid="invite-moment-grid">
            {featured.map((f) => <Tile key={f.key} format={f} locale={locale} selected={selectedKey === f.key} onSelect={onSelect} />)}
          </div>
          {selectedOther && (
            <div className="mt-3 grid grid-cols-3 gap-2.5"><Tile format={selectedOther} locale={locale} selected onSelect={onSelect} /></div>
          )}
          {!searching ? (
            <button type="button" onClick={() => setSearching(true)} className="mt-3 flex min-h-12 w-full items-center gap-3 rounded-xl border border-border px-3 text-sm font-semibold hover:bg-muted" data-testid="invite-moment-search-open">
              <Search className="size-4 text-muted-foreground" aria-hidden="true" />
              <span className="flex-1 text-left">{t('inv.moment.search', 'Search more moments')}</span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
            </button>
          ) : (
            <div className="mt-3" data-testid="invite-moment-search">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('inv.moment.search', 'Search more moments')} aria-label={t('inv.moment.search', 'Search more moments')} className="h-11 pl-9" data-testid="invite-moment-search-input" />
              </div>
              {query.trim() && (results.length ? (
                <ul className="mt-2 divide-y divide-border rounded-xl border border-border" data-testid="invite-moment-results">
                  {results.map((f) => (
                    <li key={f.key}>
                      <button type="button" onClick={() => onSelect(f.key)} className="flex min-h-12 w-full items-center gap-3 px-3 text-left text-sm hover:bg-muted" data-testid={`invite-moment-result-${f.key}`}>
                        <span className="theme-light flex size-8 items-center justify-center rounded-lg text-lg" style={{ backgroundColor: f.bg_color }} aria-hidden="true">{f.emoji}</span>
                        <span className="flex-1 font-semibold">{formatLabel(f, locale)}</span>
                        {selectedKey === f.key && <Check className="size-4 text-primary" aria-hidden="true" />}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-muted-foreground" data-testid="invite-moment-none">{t('inv.moment.search_none', 'No moment found. Try another word.')}</p>)}
            </div>
          )}
        </>
      )}

      {footer !== undefined ? footer : (
      <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 mt-auto bg-background pb-3 pt-4 lg:bottom-0">
        <Button className="h-12 w-full rounded-xl text-base font-semibold" disabled={!selectedKey} onClick={onNext} data-testid="invite-moment-next">
          {t('inv.moment.next', 'Next')}<ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
      )}
    </div>
  );
}
