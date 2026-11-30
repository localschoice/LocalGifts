'use client';

/**
 * discover.filters (spec §3, screen 037) — Review #9 redesign.
 *
 * A true overlay openable from anywhere in the app, rendered from TWO places
 * that share it:
 *   1. src/app/(customer)/(shell)/@modal/(.)discover/filters/page.js — the
 *      intercepted route (Next's documented modal pattern; the page
 *      underneath is never unmounted).
 *   2. src/app/(customer)/(shell)/discover/filters/page.js — the real,
 *      non-intercepted fallback at the same URL, for a hard load.
 *
 * Sections: Location (city / near me + 1/2/5/10/25+ km), Category
 * (multi-select), Subcategories (DB-driven, grouped under each selected
 * category, cleared when their category is removed), Gift type, Price
 * (presets + custom min/max), Occasion (the Give taxonomy's own admin-managed
 * list), Sort, and a live "Show results (N)" count. Everything writes to the
 * shared discoverStore; the backend ANDs every param.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  X, MapPin, Navigation, Tag, Layers, Gift as GiftIcon, Coins, CalendarHeart, ArrowUpDown, Check, ChevronDown,
  ShoppingBag, Utensils, Ticket, Flower2,
} from 'lucide-react';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useBrowsableCategories, useCategorySubGroups } from '@/hooks/useMainCategories';
import { useGiveTaxonomy } from '@/hooks/useGive';
import { useDiscoverCount } from '@/hooks/useDiscover';
import { useGeolocation } from '@/hooks/useGeolocation';
import { useRegionsQuery } from '@/hooks/useRegions';
import { regionName, regionSelection, placesSelection, isPlaceSelectable } from '@/lib/regionSelection';
import { selectionDisplayLabel } from '@/lib/headerLocation';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';

// Local, self-contained dictionary — same pattern as
// components/reveal/RevealScreen.jsx's own `R` object.
const COPY = {
  en: {
    title: 'Filter & sort',
    reset: 'Reset',
    close: 'Close',
    location: 'Location',
    nearMe: 'Near me',
    km: (km) => `${km} km`,
    km25: '25-50 km',
    category: 'Category',
    multiple: '(multiple allowed)',
    subcategories: 'Subcategories',
    subcategoriesHint: '(depends on chosen categories)',
    giftType: 'Gift type',
    price: 'Price',
    upTo: (n) => `Up to €${n}`,
    min: 'Min',
    max: 'Max',
    occasion: 'Occasion',
    sortBy: 'Sort by',
    showResults: 'Show results',
    all: 'All',
    giftTypes: { offer: 'Surprise', value: 'Choice' },
    sorts: { recommended: 'Recommended', nearest: 'Nearest', price_asc: 'Price: low to high', price_desc: 'Price: high to low', newest: 'Newest', name_asc: 'A–Z' },
  },
  nl: {
    title: 'Filters & sorteren',
    reset: 'Reset',
    close: 'Sluiten',
    location: 'Locatie',
    nearMe: 'Near me',
    km: (km) => `${km} km`,
    km25: '25-50 km',
    category: 'Categorie',
    multiple: '(meerdere mogelijk)',
    subcategories: 'Subcategorieën',
    subcategoriesHint: '(afhankelijk van gekozen categorieën)',
    giftType: 'Cadeau type',
    price: 'Prijs',
    upTo: (n) => `Tot €${n}`,
    min: 'Min',
    max: 'Max',
    occasion: 'Gelegenheid',
    sortBy: 'Sorteren',
    showResults: 'Resultaten tonen',
    all: 'Alles',
    giftTypes: { offer: 'Verrassing', value: 'Zelf kiezen' },
    sorts: { recommended: 'Aanbevolen', nearest: 'Dichtstbij', price_asc: 'Prijs: laag naar hoog', price_desc: 'Prijs: hoog naar laag', newest: 'Nieuwste', name_asc: 'A–Z' },
  },
};

const CATEGORY_ICONS = { shops: ShoppingBag, eat_drink: Utensils, experiences: Ticket, services_care: Flower2 };
const RADIUS_OPTIONS = [1, 2, 5, 10, null];
const PRICE_PRESETS = [
  { key: 'p25', min: null, max: 2500, label: (c) => c.upTo(25) },
  { key: 'p50', min: 2500, max: 5000, label: () => '€25 – €50' },
  { key: 'p100', min: 5000, max: 10000, label: () => '€50 – €100' },
  { key: 'p100plus', min: 10000, max: null, label: () => '€100+' },
];
const GIFT_SORTS = ['recommended', 'nearest', 'price_asc', 'price_desc', 'newest', 'name_asc'];
const PLACE_SORTS = ['recommended', 'nearest', 'name_asc'];

// Chip language shared with the rest of the redesigned Discover shell: soft
// `bg-muted` at rest, solid brand red + a check mark when active (a
// non-colour selected signal).
function Pill({ active, onClick, children, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors ${
        active ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted text-foreground hover:bg-muted/70'
      } ${className}`}
    >
      {children}
      {active && <Check className="size-4" aria-hidden="true" />}
    </button>
  );
}

function SectionLabel({ icon: Icon, children, hint }) {
  return (
    <p className="flex items-center gap-2 text-[15px] font-bold text-foreground">
      <Icon className="size-5 text-primary" aria-hidden="true" /> {children}
      {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
    </p>
  );
}

function SubGroup({ group, store }) {
  const [open, setOpen] = useState(true);
  const Icon = CATEGORY_ICONS[group.giftCategory] ?? Tag;
  return (
    <div className="rounded-2xl border border-border p-3">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-bold text-foreground">
          <Icon className="size-5 text-primary" aria-hidden="true" /> {group.name}
        </span>
        <ChevronDown className={`size-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {group.subs.map((sub) => (
            <Pill key={sub.id} active={store.subcategories.includes(sub.id)} onClick={() => store.toggleSubcategory(sub.id)} className="px-3.5 py-1.5">
              {sub.name}
            </Pill>
          ))}
        </div>
      )}
    </div>
  );
}

export function FiltersSheet() {
  const router = useRouter();
  const store = useDiscoverStore();
  const { locale } = useLocalization();
  const copy = COPY[locale] ?? COPY.en;
  const { data: browsable } = useBrowsableCategories();
  const { groups: subGroups, subIdsOf } = useCategorySubGroups(store.categories);
  const { data: taxonomy } = useGiveTaxonomy();
  const { data: regions } = useRegionsQuery();
  const { t } = useLocalization();
  const lang = locale;
  const count = useDiscoverCount();
  const { locate, locating } = useGeolocation({
    onSuccess: ({ lat, lng, label }) => store.setReferencePoint({ lat, lng, label: label ?? 'Your location' }),
    onError: (message) => toast.error(message),
  });

  // router.back() — not a push to a computed href — is Next's own
  // documented dismissal for an intercepted modal: it un-intercepts and
  // restores whatever page was already mounted underneath, preserving its
  // scroll position/state, rather than a fresh navigation.
  function close() {
    router.back();
  }

  // Gift type, price and occasion are gift-only concepts (spec §2: filters
  // are context-aware per tab); location, category and sort are shared.
  const isGiftsTab = store.tab !== 'places';
  const sorts = isGiftsTab ? GIFT_SORTS : PLACE_SORTS;
  const onDefaultPoint =
    store.defaultReferencePoint &&
    store.referencePoint?.lat === store.defaultReferencePoint.lat &&
    store.referencePoint?.lng === store.defaultReferencePoint.lng;

  // 30 Nov 2026: quick pick of a whole active region or one of its places (several places: the location sheet).
  const activeRegions = (regions ?? []).filter((r) => r.is_active);
  const point = store.referencePoint;
  const cityValue =
    point?.kind === 'region' && point.areaIds?.length === 1 ? `area:${point.areaIds[0]}`
      : point?.kind === 'places' && point.cityIds?.length === 1 ? `city:${point.cityIds[0]}`
        : '';

  function pickCity(value) {
    const [kind, id] = String(value).split(':');
    const region = kind === 'area' ? activeRegions.find((r) => r.id === id) : activeRegions.find((r) => r.places?.some((p) => p.id === id));
    if (!region) return;
    if (kind === 'area') { store.setReferencePoint(regionSelection(region)); return; }
    const place = region.places.find((p) => p.id === id);
    if (isPlaceSelectable(region, place)) store.setReferencePoint(placesSelection([{ ...place, areaId: region.id }], regions));
  }

  function selectSort(value) {
    store.setSort(value);
    // Nearest only means something relative to the visitor's own position —
    // ask for real geolocation when still on the untouched default point.
    if (value === 'nearest' && onDefaultPoint) locate();
  }

  const activePreset = PRICE_PRESETS.find((p) => p.min === store.priceMin && p.max === store.priceMax)?.key ?? null;
  const euro = (cents) => (cents == null ? '' : String(cents / 100));
  function setCustom(which, raw) {
    const cents = raw === '' || Number.isNaN(Number(raw)) ? null : Math.round(Number(raw) * 100);
    store.setPriceRange(which === 'min' ? cents : store.priceMin, which === 'max' ? cents : store.priceMax);
  }

  return (
    <Sheet open onOpenChange={(open) => { if (!open) close(); }}>
      <SheetContent aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle className="text-xl font-extrabold">{copy.title}</SheetTitle>
          <div className="flex items-center gap-2">
            <button type="button" onClick={store.reset} className="rounded-full px-3 py-1.5 text-sm font-semibold text-primary transition-colors hover:bg-accent">{copy.reset}</button>
            <button type="button" onClick={close} aria-label={copy.close} className="flex size-9 items-center justify-center rounded-full bg-muted transition-colors hover:bg-muted/70">
              <X className="size-4" />
            </button>
          </div>
        </SheetHeader>

        <SheetBody className="space-y-6 p-5">
          {/* Location: city / near me + radius */}
          <div className="space-y-2.5">
            <SectionLabel icon={MapPin}>{copy.location}</SectionLabel>
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <select
                  value={cityValue}
                  onChange={(e) => pickCity(e.target.value)}
                  aria-label={copy.location}
                  className="h-11 w-full appearance-none rounded-xl border border-border bg-muted/50 px-3.5 pr-9 text-base font-medium text-foreground md:text-sm"
                >
                  {!cityValue && <option value="">{selectionDisplayLabel(store.referencePoint, t) ?? copy.location}</option>}
                  {activeRegions.map((r) => (
                    <optgroup key={r.id} label={regionName(r, lang)}>
                      <option value={`area:${r.id}`}>{t('loc.whole_region', 'All of {region}').replace('{region}', regionName(r, lang))}</option>
                      {(r.places ?? []).filter((p) => isPlaceSelectable(r, p)).map((p) => <option key={p.id} value={`city:${p.id}`}>{p.name}</option>)}
                    </optgroup>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              </div>
              <button
                type="button"
                onClick={locate}
                disabled={locating}
                className="flex h-11 shrink-0 items-center gap-2 rounded-xl bg-muted px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 disabled:opacity-60"
              >
                <Navigation className="size-4" aria-hidden="true" /> {copy.nearMe}
              </button>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {RADIUS_OPTIONS.map((km) => (
                <Pill key={km ?? '25+'} active={store.radiusKm === km} onClick={() => store.setRadiusKm(km)} className="gap-1 px-1">
                  {km == null ? copy.km25 : copy.km(km)}
                </Pill>
              ))}
            </div>
          </div>

          {/* Category — multi-select */}
          <div className="space-y-2.5">
            <SectionLabel icon={Tag} hint={copy.multiple}>{copy.category}</SectionLabel>
            <div className="grid grid-cols-4 gap-2">
              {browsable.map((c) => {
                const active = store.categories.includes(c.giftCategory);
                const Icon = CATEGORY_ICONS[c.giftCategory] ?? Tag;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => store.toggleCategory(c.giftCategory, subIdsOf(c.giftCategory))}
                    aria-pressed={active}
                    className={`relative flex min-h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-2xl px-1 py-2 text-center text-[12px] font-semibold leading-tight transition-colors ${
                      active ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted text-foreground hover:bg-muted/70'
                    }`}
                  >
                    {active && <Check className="absolute right-1.5 top-1.5 size-3.5" aria-hidden="true" />}
                    <Icon className="size-5" aria-hidden="true" />
                    <span>{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Subcategories — grouped under each selected category */}
          {subGroups.length > 0 && (
            <div className="space-y-2.5">
              <SectionLabel icon={Layers} hint={copy.subcategoriesHint}>{copy.subcategories}</SectionLabel>
              {subGroups.map((g) => <SubGroup key={g.giftCategory} group={g} store={store} />)}
            </div>
          )}

          {isGiftsTab && (
            <div className="space-y-2.5">
              <SectionLabel icon={GiftIcon}>{copy.giftType}</SectionLabel>
              <div className="flex flex-wrap gap-2">
                <Pill active={store.giftType == null} onClick={() => store.setGiftType(null)}>{copy.all}</Pill>
                {['offer', 'value'].map((gt) => (
                  <Pill key={gt} active={store.giftType === gt} onClick={() => store.setGiftType(gt)}>{copy.giftTypes[gt]}</Pill>
                ))}
              </div>
            </div>
          )}

          {isGiftsTab && (
            <div className="space-y-2.5">
              <SectionLabel icon={Coins}>{copy.price}</SectionLabel>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PRICE_PRESETS.map((p) => (
                  <Pill
                    key={p.key}
                    active={activePreset === p.key}
                    onClick={() => (activePreset === p.key ? store.setPriceRange(null, null) : store.setPriceRange(p.min, p.max))}
                    className="px-2"
                  >
                    {p.label(copy)}
                  </Pill>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-border px-3 text-sm text-muted-foreground focus-within:ring-2 focus-within:ring-primary">
                  €
                  <input type="number" inputMode="numeric" min="0" value={euro(store.priceMin)} onChange={(e) => setCustom('min', e.target.value)} placeholder={copy.min} aria-label={copy.min} className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none md:text-sm" />
                </label>
                <span className="text-muted-foreground">–</span>
                <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-border px-3 text-sm text-muted-foreground focus-within:ring-2 focus-within:ring-primary">
                  €
                  <input type="number" inputMode="numeric" min="0" value={euro(store.priceMax)} onChange={(e) => setCustom('max', e.target.value)} placeholder={copy.max} aria-label={copy.max} className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none md:text-sm" />
                </label>
              </div>
            </div>
          )}

          {isGiftsTab && (taxonomy?.occasions?.length ?? 0) > 0 && (
            <div className="space-y-2.5">
              <SectionLabel icon={CalendarHeart}>{copy.occasion}</SectionLabel>
              <div className="flex flex-wrap gap-2">
                <Pill active={store.occasions.length === 0} onClick={store.clearOccasions}>{copy.all}</Pill>
                {taxonomy.occasions.map((o) => (
                  <Pill key={o.id} active={store.occasions.includes(o.system_key)} onClick={() => store.toggleOccasion(o.system_key)}>
                    {locale === 'nl' ? o.label_nl : o.label_en}
                  </Pill>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <SectionLabel icon={ArrowUpDown}>{copy.sortBy}</SectionLabel>
            <div className="flex flex-wrap gap-2">
              {sorts.map((value) => (
                <Pill key={value} active={store.sort === value} onClick={() => selectSort(value)}>{copy.sorts[value]}</Pill>
              ))}
            </div>
          </div>
        </SheetBody>

        <SheetFooter>
          <Button className="h-12 w-full rounded-full font-bold" size="lg" onClick={close}>
            {copy.showResults}{count != null ? ` (${count})` : ''}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
