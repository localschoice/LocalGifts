'use client';

/**
 * Location & distance selector (client brief 1 Dec 2026, #2, pages 2-5). One component for every entry point: the header (#3), the
 * Discover location pill, the Filters sheet and Give (/discover/location and /give/location, intercepted or hard-loaded).
 * Mobile: the existing bottom sheet; desktop: the existing centred panel (components/ui/sheet.jsx).
 *
 *   top (fixed)    title + close, "Gebruik mijn huidige locatie" (existing permission flow, never automatic), search
 *   middle (scrolls) "Beschikbare regio's": active areas first; the area header (pin, name, selection summary, chevron) expands /
 *                  collapses; separate "Hele regio selecteren" checkbox (empty / red minus / red check); two-column place chips
 *                  (priority nine + "Meer (+n)" / "Minder tonen"); "Overige regio's · Nog niet actief": grey rows with a lock (three,
 *                  then "Bekijk alle regio's"), never expandable, never selectable
 *   footer (fixed) distance slider (existing values incl. 25-50 km), explanation, red "Locatie toepassen"
 *
 * Everything is a draft until "Locatie toepassen" (disabled without a valid draft); closing discards it and the next opening starts from
 * the last applied selection and distance. Search never changes the selection; clearing it restores the previous view. A current
 * location replaces the draft only when it lies within an active area; otherwise the draft is kept and a message is shown.
 */
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X, Navigation, Search, MapPin, Lock, Check, Minus, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useLocalization } from '@/providers/LocalizationProvider';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { useRegionsQuery } from '@/hooks/useRegions';
import { useGeolocation } from '@/hooks/useGeolocation';
import { applyLocation } from '@/lib/appliedLocation';
import {
  regionName, activePlaces, splitPlaces, orderRegions, searchLocations, coverageAt, currentSelection, draftFromSelection,
  selectionFromDraft, LOCKED_PREVIEW_SLUGS, LOCKED_PREVIEW_COUNT,
} from '@/lib/regionSelection';

// The existing distance steps (LocationSheet since TASK 23): null = "25-50 km" (no radius chosen, the server's wide-area default).
const RADIUS_STEPS = [1, 2, 5, 10, 25, null];
const fill = (s, vars) => Object.entries(vars).reduce((acc, [k, v]) => acc.replace(`{${k}}`, String(v)), s);

function PlaceChip({ place, selected, onToggle }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      onClick={() => onToggle(place)}
      data-testid="loc-chip"
      data-place={place.name}
      className={`flex min-h-11 min-w-0 items-center justify-between gap-1.5 rounded-xl px-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        selected ? 'bg-primary/10 font-semibold text-primary' : 'bg-muted text-foreground hover:bg-muted/70'
      }`}
    >
      <span className="min-w-0 break-words leading-tight">{place.name}</span>
      {selected && <Check className="size-4 shrink-0" strokeWidth={2.5} aria-hidden="true" />}
    </button>
  );
}

function LockedRow({ region, locale, t }) {
  const name = regionName(region, locale);
  return (
    <li
      data-locked="1"
      aria-label={fill(t('loc.locked', '{region}: not active yet'), { region: name })}
      data-testid="loc-locked"
      data-region={region.short_name}
      className="flex min-h-11 items-center gap-3 px-1 text-sm text-muted-foreground"
    >
      <MapPin className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <Lock className="size-4 shrink-0" aria-hidden="true" />
    </li>
  );
}

/**
 * `standalone`: the non-intercepted route was opened directly (typed URL, shared link, reload). There is no in-app history to go back
 * to (router.back() would leave the site / show about:blank), so closing and applying go to `fallbackHref` instead.
 */
export function LocationSelector({ standalone = false, fallbackHref = '/discover' } = {}) {
  const router = useRouter();
  const { t, locale } = useLocalization();
  const applied = useDiscoverStore((s) => s.referencePoint);
  const appliedRadius = useDiscoverStore((s) => s.radiusKm);
  const { data: regions, isLoading, isError } = useRegionsQuery();

  // Draft state: starts from the last applied selection + distance; nothing is applied before "Locatie toepassen".
  const [draftState, setDraftState] = useState(null); // null = untouched (follows the applied selection once regions load)
  const draft = draftState ?? draftFromSelection(applied, regions);
  const [radiusKm, setRadiusKm] = useState(appliedRadius ?? null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(() => new Set());
  const [showAll, setShowAll] = useState(() => new Set()); // areas showing all places instead of the priority nine
  const [showAllLocked, setShowAllLocked] = useState(false);
  const [geoMessage, setGeoMessage] = useState(null); // { title, body }

  const { active, inactive } = useMemo(() => orderRegions(regions ?? []), [regions]);
  const results = useMemo(() => searchLocations(regions ?? [], query), [regions, query]);
  const searching = query.trim().length > 0;
  const draftSelection = useMemo(() => selectionFromDraft(draft, regions), [draft, regions]);

  const { locate, locating } = useGeolocation({
    onSuccess: ({ lat, lng }) => {
      const cov = coverageAt(regions ?? [], lat, lng);
      if (!cov) {
        setGeoMessage({ title: t('loc.outside', 'Not active at your location yet'), body: t('loc.choose_manually', 'Choose a location manually.') });
        return;
      }
      setGeoMessage(null);
      setDraftState({ mode: 'current', point: currentSelection({ lat, lng }, cov) });
    },
    onError: () => setGeoMessage({ title: t('loc.unavailable', 'Location unavailable'), body: t('loc.choose_manually', 'Choose a location manually.') }),
  });

  // Open by default: the area of the draft and the first active area (Haarlem); a tap on the header overrides it.
  const openByDefault = (region) => (draft.mode === 'places' && draft.areaId === region.id) || draft.point?.areaId === region.id || active[0]?.id === region.id;
  const isOpen = (region) => open.has(region.id) || (!open.has(`-${region.id}`) && openByDefault(region));
  const toggleOpen = (region) => setOpen((prev) => {
    const next = new Set(prev);
    const nowOpen = isOpen(region);
    next.delete(region.id); next.delete(`-${region.id}`);
    next.add(nowOpen ? `-${region.id}` : region.id);
    return next;
  });

  const selectedIn = (region) => (draft.mode === 'places' && draft.areaId === region.id ? draft.ids.filter((id) => activePlaces(region).some((p) => p.id === id)) : []);

  function togglePlace(region, place) {
    setGeoMessage(null);
    // One active area at a time: a place of another area (or after a current location) starts a new selection.
    const current = draft.mode === 'places' && draft.areaId === region.id ? draft.ids : [];
    const ids = current.includes(place.id) ? current.filter((id) => id !== place.id) : [...current, place.id];
    setDraftState({ mode: 'places', areaId: region.id, ids });
  }

  function toggleEntire(region) {
    setGeoMessage(null);
    const all = activePlaces(region).map((p) => p.id);
    const allOn = selectedIn(region).length === all.length;
    setDraftState({ mode: 'places', areaId: region.id, ids: allOn ? [] : all });
  }

  function close() {
    if (standalone) router.replace(fallbackHref);
    else router.back();
  }

  function apply() {
    if (!draftSelection) return;
    applyLocation(draftSelection, radiusKm);
    close();
  }

  const summary = (region) => {
    const n = selectedIn(region).length;
    if (n > 0 && n === activePlaces(region).length) return t('loc.entire_selected', 'Entire area selected');
    return n === 1 ? t('loc.selected_one', '1 place selected') : fill(t('loc.selected_n', '{n} places selected'), { n });
  };

  // A render helper (not a nested component), so the list keeps its DOM between draft changes.
  function renderArea(region, places, found) {
    const name = regionName(region, locale);
    const ids = selectedIn(region);
    const total = activePlaces(region).length;
    const state = ids.length === 0 ? 'none' : ids.length === total ? 'all' : 'some';
    const expanded = found ? true : isOpen(region);
    const split = splitPlaces(region);
    const all = showAll.has(region.id);
    const shown = found ? places : all ? split.all : split.preview;
    const subtitle = found
      ? [places.length === 1 ? t('loc.found_one', '1 place found') : fill(t('loc.found_n', '{n} places found'), { n: places.length }), summary(region)].join(' · ')
      : summary(region);
    return (
      <li key={region.id} data-testid="loc-area" data-region={region.short_name} className="space-y-2">
        <button
          type="button"
          onClick={() => !found && toggleOpen(region)}
          aria-expanded={expanded}
          aria-label={found ? undefined : fill(t(expanded ? 'loc.collapse' : 'loc.expand', expanded ? 'Hide the places of {region}' : 'Show the places of {region}'), { region: name })}
          data-testid="loc-area-header"
          className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${state === 'none' ? 'bg-muted' : 'bg-primary/10'}`}
        >
          <MapPin className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-bold text-primary">{name}</span>
            <span className="block truncate text-xs text-muted-foreground" data-testid="loc-area-summary">{subtitle}</span>
          </span>
          {!found && (expanded ? <ChevronUp className="size-5 shrink-0 text-primary" aria-hidden="true" /> : <ChevronDown className="size-5 shrink-0 text-primary" aria-hidden="true" />)}
        </button>
        {expanded && (
          <>
            {!found && (
              <button
                type="button"
                role="checkbox"
                aria-checked={state === 'all' ? 'true' : state === 'some' ? 'mixed' : 'false'}
                onClick={() => toggleEntire(region)}
                data-testid="loc-entire"
                data-state={state}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-1 text-left text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span
                  aria-hidden="true"
                  className={`flex size-5 shrink-0 items-center justify-center rounded-md border-2 ${state === 'none' ? 'border-border bg-background' : 'border-primary bg-primary text-primary-foreground'}`}
                >
                  {state === 'all' && <Check className="size-3.5" strokeWidth={3} />}
                  {state === 'some' && <Minus className="size-3.5" strokeWidth={3} />}
                </span>
                {state === 'all' ? t('loc.entire_selected', 'Entire area selected') : t('loc.select_entire', 'Select entire area')}
              </button>
            )}
            <div className="grid grid-cols-2 gap-2" data-testid="loc-chips">
              {shown.map((p) => (
                <PlaceChip key={p.id} place={p} selected={ids.includes(p.id)} onToggle={(place) => togglePlace(region, place)} />
              ))}
              {!found && split.hidden.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAll((prev) => { const next = new Set(prev); if (all) next.delete(region.id); else next.add(region.id); return next; })}
                  aria-expanded={all}
                  data-testid="loc-more"
                  className="flex min-h-11 items-center justify-between gap-1.5 rounded-xl border border-border bg-background px-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {all ? t('loc.less', 'Show less') : fill(t('loc.more', 'More (+{n})'), { n: split.hidden.length })}
                  {all ? <ChevronUp className="size-4 shrink-0" aria-hidden="true" /> : <ChevronDown className="size-4 shrink-0" aria-hidden="true" />}
                </button>
              )}
            </div>
          </>
        )}
      </li>
    );
  }

  const lockedList = searching ? results.inactive : showAllLocked ? inactive : (() => {
    const pick = LOCKED_PREVIEW_SLUGS.map((slug) => inactive.find((r) => r.slug === slug)).filter(Boolean);
    return (pick.length ? pick : inactive).slice(0, LOCKED_PREVIEW_COUNT);
  })();

  const currentOn = draft.mode === 'current';
  const sliderIndex = RADIUS_STEPS.indexOf(radiusKm) === -1 ? RADIUS_STEPS.length - 1 : RADIUS_STEPS.indexOf(radiusKm);
  const radiusLabel = radiusKm == null ? '25–50 km' : `${radiusKm} km`;

  return (
    <Sheet open onOpenChange={(o) => { if (!o) close(); }}>
      <SheetContent aria-describedby={undefined} data-testid="location-selector">
        <SheetHeader className="pb-2">
          <SheetTitle className="text-lg font-bold">{t('loc.title', 'Location & distance')}</SheetTitle>
          <button type="button" onClick={close} aria-label={t('loc.close', 'Close')} data-testid="loc-close" className="flex size-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <X className="size-5" />
          </button>
        </SheetHeader>

        {/* Fixed top: current location (also during search) + search */}
        <div className="shrink-0 space-y-2.5 px-5 pb-3">
          <button
            type="button"
            onClick={locate}
            disabled={locating}
            aria-pressed={currentOn}
            data-testid="loc-current"
            className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-70 ${currentOn ? 'bg-primary/10' : 'bg-muted hover:bg-muted/70'}`}
          >
            {locating ? <Loader2 className="size-5 shrink-0 animate-spin text-primary" aria-hidden="true" /> : <Navigation className="size-5 shrink-0 text-primary" aria-hidden="true" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-foreground">
                {locating ? t('loc.locating', 'Finding your location…') : currentOn ? fill(t('loc.current_selected', 'Current location: {place}'), { place: draft.point.label }) : t('loc.current', 'Use my current location')}
              </span>
              <span className="block truncate text-xs text-muted-foreground">{t('loc.current_sub', 'Find gifts near you')}</span>
            </span>
            {currentOn && <Check className="size-4 shrink-0 text-primary" strokeWidth={2.5} aria-hidden="true" />}
          </button>
          {geoMessage && (
            <div role="alert" data-testid="loc-geo-message" className="rounded-xl bg-muted px-3 py-2 text-sm">
              <p className="font-semibold text-foreground">{geoMessage.title}</p>
              <p className="text-muted-foreground">{geoMessage.body}</p>
            </div>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('loc.search_placeholder', 'Search for an area or place')}
              aria-label={t('loc.search_aria', 'Search for an area or place')}
              data-testid="loc-search"
              className="h-11 w-full rounded-xl border border-border bg-muted/60 pl-10 pr-11 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary md:text-sm [&::-webkit-search-cancel-button]:hidden"
            />
            {searching && (
              <button type="button" onClick={() => setQuery('')} aria-label={t('loc.clear_search', 'Clear search')} data-testid="loc-search-clear" className="absolute right-0.5 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground">
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>

        {/* Middle: scrolls on its own */}
        <SheetBody className="space-y-5 px-5 pb-5" data-testid="loc-list">
          {isLoading && <p className="text-sm text-muted-foreground">{t('loc.loading', 'Loading areas…')}</p>}
          {isError && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">{t('loc.error', 'The areas could not be loaded. Try again later.')}</p>}

          {searching && results.active.length === 0 && results.inactive.length === 0 && (
            <div className="py-6 text-center" data-testid="loc-no-results">
              <p className="text-sm font-semibold text-foreground">{t('loc.no_results', 'No locations found')}</p>
              <p className="text-sm text-muted-foreground">{t('loc.choose_manually', 'Choose a location manually.')}</p>
              <button type="button" onClick={() => setQuery('')} className="mt-2 min-h-11 rounded-full px-4 text-sm font-semibold text-primary hover:bg-primary/10">{t('loc.clear_search', 'Clear search')}</button>
            </div>
          )}

          {(searching ? results.active.length > 0 : active.length > 0) && (
            <section>
              <h3 className="pb-2 text-sm font-bold text-foreground">{searching ? t('loc.results', 'Results') : t('loc.available', 'Available areas')}</h3>
              <ul className="space-y-3">
                {searching
                  ? results.active.map(({ region, places, regionMatch }) => renderArea(region, places, !regionMatch))
                  : active.map((region) => renderArea(region, null, false))}
              </ul>
            </section>
          )}

          {lockedList.length > 0 && (
            <section data-testid="loc-other">
              <div className="flex items-baseline justify-between gap-2 pb-1">
                <h3 className="text-sm font-bold text-foreground">{t('loc.other', 'Other areas')}</h3>
                <span className="text-xs text-muted-foreground" data-testid="loc-not-active">{t('loc.not_active', 'Not active yet')}</span>
              </div>
              <ul>
                {lockedList.map((r) => <LockedRow key={r.id} region={r} locale={locale} t={t} />)}
              </ul>
              {!searching && inactive.length > LOCKED_PREVIEW_COUNT && (
                <button type="button" onClick={() => setShowAllLocked((v) => !v)} aria-expanded={showAllLocked} data-testid="loc-view-all" className="mt-1 min-h-11 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  {showAllLocked ? t('loc.less', 'Show less') : t('loc.view_all', 'View all areas')}
                </button>
              )}
            </section>
          )}
        </SheetBody>

        {/* Footer: distance, explanation, Apply (safe area) */}
        <SheetFooter className="space-y-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-foreground" id="loc-distance-label">{t('loc.distance', 'Distance')}</span>
            <span className="text-sm font-bold text-primary" data-testid="loc-distance-value">{radiusLabel}</span>
          </div>
          <input
            type="range"
            min={0}
            max={RADIUS_STEPS.length - 1}
            step={1}
            value={sliderIndex}
            onChange={(e) => setRadiusKm(RADIUS_STEPS[Number(e.target.value)])}
            aria-labelledby="loc-distance-label"
            aria-valuetext={radiusLabel}
            data-testid="loc-distance"
            className="w-full accent-primary"
          />
          <div className="flex justify-between text-xs text-muted-foreground" aria-hidden="true">
            <span>1 km</span><span>10 km</span><span>25–50 km</span>
          </div>
          <p className="text-xs text-muted-foreground">{t('loc.footer_note', 'Results near your selected locations.')}</p>
          <Button className="w-full rounded-full" size="lg" onClick={apply} disabled={!draftSelection} data-testid="loc-apply">
            {t('loc.apply', 'Apply location')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
