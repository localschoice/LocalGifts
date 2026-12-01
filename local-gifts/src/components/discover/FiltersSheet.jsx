'use client';

/**
 * discover.filters — the Ontdek filter panel (client brief 1 Dec 2026, #7; layout per the page-15 mock-up).
 *
 * A true overlay openable from anywhere in the app, rendered from TWO places that share it:
 *   1. src/app/(customer)/(shell)/@modal/(.)discover/filters/page.js — the intercepted route (Next's documented modal pattern; the page
 *      underneath is never unmounted).
 *   2. src/app/(customer)/(shell)/discover/filters/page.js — the real, non-intercepted fallback at the same URL, for a hard load.
 *
 * Categories and location are chosen on Ontdek; here they are context chips (the distance chip opens the one shared Location & distance
 * selector, brief #2, no location controls of its own). The panel edits a DRAFT: per selected category the subcategories (checkboxes,
 * preselected from Ontdek), and for Cadeaus price per Gift, Gift type and usage options. Plekken show only filters backed by business data
 * (subcategories, usage options). The fixed red button shows the real result count of the draft for the active tab and applies it;
 * "Wis filters" clears the panel refinements (all subcategories of the selected categories again, sort back to the default); categories
 * and location stay. Sorteren stays on Ontdek. Closing without applying keeps Ontdek unchanged.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Slider } from '@base-ui/react/slider';
import { X, MapPin, ChevronDown, Tag, Gift as GiftIcon, Check, ShoppingBag, Utensils, Ticket, Flower2 } from 'lucide-react';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useBrowsableCategories, useCategorySubGroups } from '@/hooks/useMainCategories';
import { useDiscoverCount } from '@/hooks/useDiscover';
import { selectionDisplayLabel } from '@/lib/headerLocation';
import { categoryAccent } from '@/lib/categoryColors';
import { groupState, toggleCheck } from '@/lib/discoverSubcategories';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';

const CATEGORY_ICONS = { shops: ShoppingBag, eat_drink: Utensils, experiences: Ticket, services_care: Flower2 };
const USAGE = ['on_site', 'pickup', 'delivery', 'at_home'];
// The existing price ranges (up to €25, €25-50, €50-100, €100+) as the stops of one range slider: index 0..4 = €0, €25, €50, €100, €100+.
const STOPS = [0, 2500, 5000, 10000, null];
const nearest = (cents, idxs) => idxs.reduce((best, i) => (Math.abs(STOPS[i] - cents) < Math.abs(STOPS[best] - cents) ? i : best), idxs[0]);
const stopOfMin = (cents) => (cents == null ? 0 : nearest(cents, [0, 1, 2, 3]));
const stopOfMax = (cents) => (cents == null ? 4 : nearest(cents, [1, 2, 3]));
const euro = (cents) => `€${Math.round(cents / 100)}`;

const SEL_BG = 'border-[color:var(--cat)] bg-[color-mix(in_srgb,var(--cat)_9%,var(--background))]';
const SEL_LABEL = 'text-[color-mix(in_srgb,var(--cat)_62%,black)] dark:text-[color-mix(in_srgb,var(--cat)_65%,white)]';
const THUMB = 'size-5 rounded-full border-2 border-primary bg-background shadow-sm select-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary';

function draftFrom(store) {
  return {
    subcategories: store.subcategories ?? [], excludedSubcategories: store.excludedSubcategories ?? [], usageOptions: store.usageOptions ?? [],
    giftType: store.giftType, priceMin: store.priceMin, priceMax: store.priceMax, occasions: store.occasions ?? [], sort: store.sort,
  };
}

function CheckRow({ checked, onChange, children, testId, locked }) {
  return (
    <label className={`flex min-h-8 items-center gap-2 text-[13px] leading-tight text-foreground ${locked ? 'cursor-default' : 'cursor-pointer'}`} data-testid={testId} data-checked={checked ? 'true' : 'false'}>
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={onChange} aria-disabled={locked || undefined} />
      <span aria-hidden="true" className={`flex size-4.5 shrink-0 items-center justify-center rounded-[5px] border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary ${checked ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background'} ${locked ? 'opacity-60' : ''}`}>
        {checked && <Check className="size-3" strokeWidth={3.5} />}
      </span>
      <span className="min-w-0">{children}</span>
    </label>
  );
}

function SubGroup({ group, draft, setDraft }) {
  const [open, setOpen] = useState(true);
  const Icon = CATEGORY_ICONS[group.giftCategory] ?? Tag;
  const ids = group.subs.map((s) => s.id);
  const st = groupState(ids, draft.subcategories, draft.excludedSubcategories);
  return (
    <div className="border-b border-border py-1 last:border-b-0" style={{ '--cat': categoryAccent(group.giftCategory) }} data-testid={`filter-group-${group.giftCategory}`}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex min-h-9 w-full items-center justify-between">
        <span className="flex items-center gap-2 text-[15px] font-bold text-foreground">
          <Icon className="size-5 text-[color:var(--cat)]" aria-hidden="true" /> {group.name}
        </span>
        <ChevronDown className={`size-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="grid grid-cols-2 gap-x-3 pb-1 pl-7">
          {group.subs.map((sub) => {
            const checked = st.checked.has(sub.id);
            return (
              <CheckRow
                key={sub.id}
                checked={checked}
                locked={checked && st.checked.size === 1}
                testId={`filter-sub-${sub.id}`}
                onChange={() => {
                  const next = toggleCheck(ids, draft.subcategories, draft.excludedSubcategories, sub.id);
                  if (next) setDraft((d) => ({ ...d, subcategories: next.include, excludedSubcategories: next.exclude }));
                }}
              >
                {sub.name}
              </CheckRow>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SectionLabel({ icon: Icon, children, right }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <p className="flex items-center gap-2 text-[15px] font-bold text-foreground">
        <Icon className="size-4.5 text-foreground" aria-hidden="true" /> {children}
      </p>
      {right}
    </div>
  );
}

export function FiltersSheet() {
  const router = useRouter();
  const store = useDiscoverStore();
  const { t } = useLocalization();
  const { data: browsable } = useBrowsableCategories();
  const { groups: subGroups } = useCategorySubGroups(store.categories);
  const [draft, setDraft] = useState(() => draftFrom(useDiscoverStore.getState()));
  const count = useDiscoverCount(draft);
  const isGiftsTab = store.tab !== 'places';

  // router.back() — not a push to a computed href — is Next's own documented dismissal for an intercepted modal: it un-intercepts and
  // restores whatever page was already mounted underneath, preserving its scroll position/state, rather than a fresh navigation.
  function close() {
    router.back();
  }
  function apply() {
    store.applyRefinements(draft);
    close();
  }
  // "Wis filters": panel refinements only; categories and location stay; all subcategories of the selected categories again; default sort.
  function clearAll() {
    setDraft({ subcategories: [], excludedSubcategories: [], usageOptions: [], giftType: null, priceMin: null, priceMax: null, occasions: [], sort: 'recommended' });
  }
  // Brief 1 Dec 2026 (#2): every entry point opens the one Location & distance selector.
  function openLocation() {
    router.push('/discover/location');
  }

  const selectedCats = (browsable ?? []).filter((c) => store.categories.includes(c.giftCategory));
  const distance = store.referencePoint && store.radiusKm != null
    ? t('od.within_km', 'Within {km} km').replace('{km}', store.radiusKm)
    : selectionDisplayLabel(store.referencePoint, t);

  const priceValue = [stopOfMin(draft.priceMin), stopOfMax(draft.priceMax)];
  const priceLabel = `${euro(draft.priceMin ?? 0)} – ${draft.priceMax == null ? '€100+' : euro(draft.priceMax)}`;
  function setPrice(value) {
    const [lo, hi] = Array.isArray(value) ? value : [value, 4];
    setDraft((d) => ({ ...d, priceMin: lo === 0 ? null : STOPS[lo], priceMax: hi === 4 ? null : STOPS[hi] }));
  }

  // Usage options: [] = all four (shown all checked); the last checked one cannot be unchecked.
  const usageChecked = draft.usageOptions.length ? draft.usageOptions : USAGE;
  function toggleUsage(key) {
    const next = usageChecked.includes(key) ? usageChecked.filter((k) => k !== key) : [...usageChecked, key];
    if (!next.length) return;
    setDraft((d) => ({ ...d, usageOptions: next.length === USAGE.length ? [] : USAGE.filter((k) => next.includes(k)) }));
  }

  const noun = isGiftsTab ? 'gifts' : 'places';
  const applyLabel = count == null ? t(`od.apply.${noun}_none`, isGiftsTab ? 'Show gifts' : 'Show places')
    : count === 1 ? t(`od.apply.${noun}_one`, isGiftsTab ? 'Show 1 gift' : 'Show 1 place')
      : t(`od.apply.${noun}_many`, isGiftsTab ? 'Show {count} gifts' : 'Show {count} places').replace('{count}', count);

  const typeChip = (gt) => {
    const on = draft.giftType === gt;
    return (
      <button
        key={gt}
        type="button"
        aria-pressed={on}
        data-testid={`filter-type-${gt}`}
        onClick={() => setDraft((d) => ({ ...d, giftType: on ? null : gt }))}
        style={{ '--cat': '#EC0005' }}
        className={`inline-flex h-8 items-center justify-center gap-1 rounded-full border px-4 text-[13px] font-medium transition-colors ${on ? `${SEL_BG} ${SEL_LABEL} font-semibold` : 'border-border bg-background text-foreground hover:bg-muted/60'}`}
      >
        {t(`od.panel.type.${gt}`, gt === 'value' ? 'Choice' : 'Surprise')}
        {on && <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />}
      </button>
    );
  };

  return (
    <Sheet open onOpenChange={(open) => { if (!open) close(); }}>
      <SheetContent aria-describedby={undefined} data-testid="filters-panel">
        <SheetHeader className="flex-col items-stretch gap-2 px-5 pb-2 pt-3">
          <div className="flex items-center justify-between">
            <SheetTitle className="text-xl font-extrabold">{t('od.panel.title', 'Filters')}</SheetTitle>
            <button type="button" onClick={close} aria-label={t('od.panel.close', 'Close')} className="flex size-9 items-center justify-center rounded-full transition-colors hover:bg-muted">
              <X className="size-5" />
            </button>
          </div>
          {/* Context: what is chosen on Ontdek (not a second set of category controls). */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('od.panel.context', 'Your selection on Discover')} data-testid="filter-context">
            {selectedCats.map((c) => (
              <span key={c.id} style={{ '--cat': categoryAccent(c.giftCategory) }} className={`inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-semibold ${SEL_BG} ${SEL_LABEL}`} data-testid={`filter-context-cat-${c.giftCategory}`}>
                {c.name}
              </span>
            ))}
            {distance && (
              <button type="button" onClick={openLocation} data-testid="filters-location" className="inline-flex h-6 items-center gap-1 rounded-full border border-border bg-background px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted">
                <MapPin className="size-3.5 text-primary" aria-hidden="true" /> {distance}
                <ChevronDown className="size-3 text-muted-foreground" aria-hidden="true" />
              </button>
            )}
          </div>
        </SheetHeader>

        <SheetBody className="space-y-3 px-5 pb-3 pt-1">
          {subGroups.length > 0 ? (
            <div data-testid="filter-subcategories">
              {subGroups.map((g) => <SubGroup key={g.giftCategory} group={g} draft={draft} setDraft={setDraft} />)}
            </div>
          ) : (
            <p className="text-[13px] text-muted-foreground" data-testid="filter-no-category">{t('od.panel.no_category', 'Choose a category on Discover to refine by subcategory.')}</p>
          )}

          {isGiftsTab && (
            <div className="space-y-1 border-t border-border pt-3" data-testid="filter-price">
              <SectionLabel icon={Tag} right={<span className="text-[13px] font-bold text-foreground" data-testid="filter-price-label">{priceLabel}</span>}>
                {t('od.panel.price', 'Price per gift')}
              </SectionLabel>
              <Slider.Root value={priceValue} onValueChange={setPrice} min={0} max={4} step={1} minStepsBetweenValues={1} thumbAlignment="edge" className="px-1">
                <Slider.Control className="flex w-full touch-none items-center py-3 select-none">
                  <Slider.Track className="h-1 w-full rounded-full bg-border select-none">
                    <Slider.Indicator className="rounded-full bg-primary select-none" />
                    <Slider.Thumb index={0} aria-label={t('od.panel.price_min', 'Minimum price')} data-testid="filter-price-min" className={THUMB} />
                    <Slider.Thumb index={1} aria-label={t('od.panel.price_max', 'Maximum price')} data-testid="filter-price-max" className={THUMB} />
                  </Slider.Track>
                </Slider.Control>
              </Slider.Root>
            </div>
          )}

          {isGiftsTab && (
            <div className="space-y-2 border-t border-border pt-3" data-testid="filter-type">
              <SectionLabel icon={GiftIcon}>{t('od.panel.type', 'Gift type')}</SectionLabel>
              <div className="flex flex-wrap gap-2 pl-6.5">{['value', 'offer'].map(typeChip)}</div>
            </div>
          )}

          <div className="space-y-1 border-t border-border pt-3" data-testid="filter-usage">
            <SectionLabel icon={MapPin}>{t('od.panel.usage', 'Where to use')}</SectionLabel>
            <div className="grid grid-cols-2 gap-x-3 pl-6.5 sm:grid-cols-4">
              {USAGE.map((key) => (
                <CheckRow key={key} checked={usageChecked.includes(key)} locked={usageChecked.length === 1 && usageChecked.includes(key)} testId={`filter-usage-${key}`} onChange={() => toggleUsage(key)}>
                  {t(`od.usage.${key}`, key)}
                </CheckRow>
              ))}
            </div>
          </div>
        </SheetBody>

        <SheetFooter className="space-y-1 px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
          <button type="button" onClick={apply} data-testid="filter-apply" className="flex h-12 w-full items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
            {applyLabel}
          </button>
          <button type="button" onClick={clearAll} data-testid="filter-clear" className="mx-auto block min-h-8 px-3 text-[13px] font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground">
            {t('od.clear', 'Clear filters')}
          </button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
