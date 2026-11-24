'use client';

/**
 * Gift Reveal V10 - the checkout occasion picker (client pack, final rules): the universal occasion is selected by default and the buyer can
 * continue without choosing; ~6 popular shortcuts are shown as chips, plus "All occasions", a sheet with every occasion grouped by category
 * and a search. One tap selects (and closes the sheet). No category -> subcategory steps.
 *
 * `value` is the occasion's English label (what checkout saves in `occasion`, unchanged). Data: GET /api/lg/occasions (useOccasions).
 */
import { useMemo, useState } from 'react';
import { Check, ChevronRight, Search, X } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const MAX_SHORTCUTS = 6;

const labelOf = (o, locale) => (locale === 'nl' ? o.label_nl || o.label_en : o.label_en || o.label_nl) || o.value;
const fold = (v) => (v ?? '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

function OccasionIcon({ occasion, className }) {
  if (!occasion.icon_asset) return null;
  return (
    <span
      aria-hidden="true"
      className={cn('flex size-7 shrink-0 items-center justify-center rounded-full', className)}
      style={{ backgroundColor: occasion.icon_background || undefined }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- small decorative SVG from /public, no optimisation needed */}
      <img src={`/reveal/occasions/${occasion.icon_asset}`} alt="" width={18} height={18} className="size-4.5" loading="lazy" />
    </span>
  );
}

export function OccasionPicker({ occasions, categories, value, onChange, locale, t }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const chips = useMemo(() => {
    const def = occasions.find((o) => o.is_default);
    const shortcuts = occasions
      .filter((o) => !o.is_default && o.shortcut_rank != null)
      .sort((a, b) => a.shortcut_rank - b.shortcut_rank)
      .slice(0, MAX_SHORTCUTS);
    const list = [def, ...shortcuts].filter(Boolean);
    const selected = occasions.find((o) => o.value === value);
    if (selected && !list.some((o) => o.value === selected.value)) list.push(selected);
    return list;
  }, [occasions, value]);

  const groups = useMemo(() => {
    const q = fold(query);
    const matches = (o) => !q || fold(o.label_nl).includes(q) || fold(o.label_en).includes(q);
    const known = new Set(categories.map((c) => c.key));
    const out = categories.map((c) => ({ key: c.key, label: locale === 'nl' ? c.label_nl : c.label_en, items: occasions.filter((o) => o.category_key === c.key && matches(o)) }));
    const rest = occasions.filter((o) => !known.has(o.category_key) && matches(o));
    if (rest.length) out.push({ key: '__other', label: null, items: rest });
    return out.filter((g) => g.items.length);
  }, [occasions, categories, query, locale]);

  const pick = (v) => {
    onChange(v);
    setOpen(false);
    setQuery('');
  };

  return (
    <>
      <div
        role="group"
        aria-label={t('checkout.personalise.occasion', "What's the occasion?")}
        data-testid="occasion-list"
        className="flex flex-wrap gap-2"
      >
        {chips.map((o) => {
          const selected = o.value === value;
          return (
            <button
              key={o.key}
              type="button"
              onClick={() => onChange(o.value)}
              aria-pressed={selected}
              data-testid={`occasion-${o.value}`}
              className={cn(
                'flex min-h-11 items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                selected ? 'border-primary bg-accent font-bold text-primary' : 'border-border bg-card font-medium text-navy hover:bg-muted/40'
              )}
            >
              <OccasionIcon occasion={o} />
              <span>{labelOf(o, locale)}</span>
              {selected && <Check className="size-4 shrink-0" aria-hidden="true" />}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setOpen(true)}
          data-testid="occasion-all"
          aria-haspopup="dialog"
          className="flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {t('checkout.personalise.occasion_all', 'All occasions')}
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>

      <Sheet open={open} onOpenChange={(next) => { setOpen(next); if (!next) setQuery(''); }}>
        <SheetContent aria-describedby={undefined} data-testid="occasion-sheet">
          <SheetHeader className="flex-col items-stretch gap-3">
            <div className="flex items-center justify-between gap-3">
              <SheetTitle className="text-lg font-extrabold">{t('checkout.personalise.occasion_sheet_title', 'Choose an occasion')}</SheetTitle>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t('checkout.personalise.occasion_close', 'Close')}
                className="flex size-9 items-center justify-center rounded-full bg-muted transition-colors hover:bg-muted/70"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('checkout.personalise.occasion_search', 'Search occasions')}
                aria-label={t('checkout.personalise.occasion_search', 'Search occasions')}
                data-testid="occasion-search"
                className="h-11 rounded-2xl pl-9 text-base"
              />
            </div>
          </SheetHeader>
          <SheetBody className="px-5 pb-6">
            {groups.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground" aria-live="polite">{t('checkout.personalise.occasion_no_results', 'No occasions found')}</p>
            ) : (
              groups.map((g) => (
                <section key={g.key} className="pt-3" aria-label={g.label || undefined}>
                  {g.label && <h4 className="pb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{g.label}</h4>}
                  <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                    {g.items.map((o) => {
                      const selected = o.value === value;
                      return (
                        <li key={o.key}>
                          <button
                            type="button"
                            onClick={() => pick(o.value)}
                            aria-pressed={selected}
                            data-testid={`occasion-sheet-${o.key}`}
                            className={cn(
                              'flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-[15px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                              selected ? 'bg-accent font-bold text-primary' : 'font-medium text-navy hover:bg-muted/40'
                            )}
                          >
                            <OccasionIcon occasion={o} />
                            <span className="min-w-0 flex-1">{labelOf(o, locale)}</span>
                            {selected && <Check className="size-4 shrink-0" aria-hidden="true" />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))
            )}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}
