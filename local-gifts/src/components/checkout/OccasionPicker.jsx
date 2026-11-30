'use client';

/**
 * Gift Reveal V10 - the checkout occasion picker. The universal occasion is selected by default and the buyer can continue without
 * choosing. One tap selects. No category -> subcategory steps.
 *
 * Checkout refinements 30 Nov 2026 (brief 02, 4.1 / 4.2): a compact 3 x 2 grid - the five Admin shortcuts (shortcut_rank) and "Meer".
 * An occasion chosen from "Meer" that is not one of the five takes the fifth place, so the choice stays visible. "Meer" opens a compact
 * overlay with the complete occasion library as the same tiles (shortcuts first, then the rest per category behind "Overige momenten");
 * it closes on selection and the card updates at once.
 *
 * `value` is the occasion's English label (what checkout saves in `occasion`, unchanged). Data: GET /api/lg/occasions (useOccasions).
 */
import { useMemo, useState } from 'react';
import { Check, MoreHorizontal, X } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

const GRID_SIZE = 5;
const OVERLAY_FIRST = 15;

const labelOf = (o, locale) => (locale === 'nl' ? o.label_nl || o.label_en : o.label_en || o.label_nl) || o.value;

function OccasionIcon({ occasion, className }) {
  if (!occasion.icon_asset) return <span aria-hidden="true" className={cn('size-9 shrink-0 rounded-full bg-muted', className)} />;
  return (
    <span
      aria-hidden="true"
      className={cn('flex size-9 shrink-0 items-center justify-center rounded-full', className)}
      style={{ backgroundColor: occasion.icon_background || undefined }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- small decorative SVG from /public, no optimisation needed */}
      <img src={`/reveal/occasions/${occasion.icon_asset}`} alt="" width={22} height={22} className="size-5.5" loading="lazy" />
    </span>
  );
}

const TILE = 'relative flex min-h-[78px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border px-1 py-2.5 text-center text-[12.5px] leading-tight min-[380px]:text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const tileState = (selected) => (selected
  ? 'border-primary bg-accent font-bold text-primary'
  : 'border-transparent bg-accent/45 font-semibold text-navy hover:border-primary/30');

function Tile({ occasion, selected, onClick, locale, testId }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected} data-testid={testId} className={cn(TILE, tileState(selected))}>
      <OccasionIcon occasion={occasion} />
      <span className="line-clamp-2 w-full hyphens-auto [overflow-wrap:anywhere]" lang={locale}>{labelOf(occasion, locale)}</span>
      {selected && <Check className="absolute right-1.5 top-1.5 size-3.5" aria-hidden="true" />}
    </button>
  );
}

export function OccasionPicker({ occasions, categories, value, onChange, locale, t }) {
  const [open, setOpen] = useState(false);
  const [showRest, setShowRest] = useState(false);

  const shortcuts = useMemo(
    () => occasions.filter((o) => !o.is_default && o.shortcut_rank != null).sort((a, b) => a.shortcut_rank - b.shortcut_rank),
    [occasions]
  );

  const tiles = useMemo(() => {
    const list = shortcuts.slice(0, GRID_SIZE);
    const selected = occasions.find((o) => o.value === value);
    // a choice from the overlay outside the five takes the fifth place (the default "any occasion" stays out of the grid)
    if (selected && !selected.is_default && !list.some((o) => o.value === selected.value)) list.splice(Math.min(list.length, GRID_SIZE - 1), 1, selected);
    return list;
  }, [shortcuts, occasions, value]);

  // The overlay: every shortcut first, then the default, then the rest in category order (Admin order inside a category).
  const { first, rest } = useMemo(() => {
    const order = new Map(categories.map((c, i) => [c.key, i]));
    const seen = new Set(shortcuts.map((o) => o.key));
    const def = occasions.filter((o) => o.is_default && !seen.has(o.key));
    def.forEach((o) => seen.add(o.key));
    const others = occasions
      .filter((o) => !seen.has(o.key))
      .map((o, i) => ({ o, i }))
      .sort((a, b) => (order.get(a.o.category_key) ?? 999) - (order.get(b.o.category_key) ?? 999) || a.i - b.i)
      .map(({ o }) => o);
    const all = [...shortcuts, ...def, ...others];
    return { first: all.slice(0, OVERLAY_FIRST), rest: all.slice(OVERLAY_FIRST) };
  }, [occasions, categories, shortcuts]);

  const restGroups = useMemo(() => {
    const known = new Map(categories.map((c) => [c.key, locale === 'nl' ? c.label_nl : c.label_en]));
    const groups = [];
    for (const o of rest) {
      const key = known.has(o.category_key) ? o.category_key : '__other';
      let g = groups.find((x) => x.key === key);
      if (!g) { g = { key, label: known.get(key) ?? null, items: [] }; groups.push(g); }
      g.items.push(o);
    }
    return groups;
  }, [rest, categories, locale]);

  // The selected occasion lives behind "Overige momenten": show that part straight away.
  const selectedInRest = rest.some((o) => o.value === value);

  const pick = (v) => {
    onChange(v);
    setOpen(false);
    setShowRest(false);
  };

  return (
    <>
      <div
        role="group"
        aria-label={t('checkout.personalise.occasion', "What's the occasion?")}
        data-testid="occasion-list"
        className="grid grid-cols-3 gap-2 min-[380px]:gap-2.5"
      >
        {tiles.map((o) => (
          <Tile key={o.key} occasion={o} selected={o.value === value} onClick={() => onChange(o.value)} locale={locale} testId={`occasion-${o.value}`} />
        ))}
        <button
          type="button"
          onClick={() => setOpen(true)}
          data-testid="occasion-all"
          aria-haspopup="dialog"
          className={cn(TILE, tileState(false))}
        >
          <span aria-hidden="true" className="flex size-9 items-center justify-center"><MoreHorizontal className="size-6 text-navy" /></span>
          <span>{t('pf.co30.more', 'More')}</span>
        </button>
      </div>

      <Sheet open={open} onOpenChange={(next) => { setOpen(next); if (!next) setShowRest(false); }}>
        <SheetContent aria-describedby={undefined} data-testid="occasion-sheet">
          <SheetHeader className="items-start pb-3">
            <div className="min-w-0 space-y-1">
              <SheetTitle className="text-[22px] font-extrabold leading-tight tracking-tight text-navy">{t('pf.co30.more_title', 'Choose an occasion')}</SheetTitle>
              <p className="text-sm text-muted-foreground">{t('pf.co30.more_subtitle', 'Find the perfect moment for your gift.')}</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t('pf.co30.more_close', 'Close')}
              className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-background transition-colors hover:bg-muted"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </SheetHeader>
          <SheetBody className="px-5 pb-6">
            <div className="grid grid-cols-3 gap-2 min-[380px]:gap-2.5">
              {first.map((o) => (
                <Tile key={o.key} occasion={o} selected={o.value === value} onClick={() => pick(o.value)} locale={locale} testId={`occasion-sheet-${o.key}`} />
              ))}
            </div>
            {rest.length > 0 && (showRest || selectedInRest ? (
              restGroups.map((g) => (
                <section key={g.key} className="pt-4" aria-label={g.label || undefined} data-testid="occasion-sheet-rest">
                  {g.label && <h4 className="pb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{g.label}</h4>}
                  <div className="grid grid-cols-3 gap-2 min-[380px]:gap-2.5">
                    {g.items.map((o) => (
                      <Tile key={o.key} occasion={o} selected={o.value === value} onClick={() => pick(o.value)} locale={locale} testId={`occasion-sheet-${o.key}`} />
                    ))}
                  </div>
                </section>
              ))
            ) : (
              <button
                type="button"
                onClick={() => setShowRest(true)}
                className="mt-2.5 flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-2xl border border-border bg-background text-sm font-semibold text-navy hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                data-testid="occasion-sheet-more"
              >
                <MoreHorizontal className="size-5" aria-hidden="true" />
                {t('pf.co30.more_rest', 'Other occasions')}
              </button>
            ))}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}
