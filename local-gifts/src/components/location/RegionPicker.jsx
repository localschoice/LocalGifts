'use client';

/**
 * Region / place picker (client letter 30 Nov 2026, nationwide location structure). Used by the Discover / Home location sheet and the
 * Give location sheet. Every region and place is listed and searchable (region name NL / EN, place, municipality); a region Admin has
 * not switched on is shown greyed with "Binnenkort" / "Coming soon" and cannot be chosen, nor can its places.
 *
 * Choices: the whole region ("Heel Regio Haarlem"), one place, or several places (tick more places). Ticking a place while the whole
 * region is chosen switches to just that place; unticking the last place goes back to the whole region of that place.
 * `value` / `onChange` use the selection shape of lib/regionSelection.js (a current-location point is simply "nothing ticked" here).
 */
import { useMemo, useState } from 'react';
import { Search, X, Check, ChevronDown, MapPin } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useRegionsQuery } from '@/hooks/useRegions';
import {
  regionName, regionSelection, placesSelection, isPlaceSelectable, isRegionSelected, isPlaceSelected, searchRegions,
} from '@/lib/regionSelection';

const fill = (s, vars) => Object.entries(vars).reduce((acc, [k, v]) => acc.replace(`{${k}}`, v), s);

function Tick({ on, disabled }) {
  return (
    <span
      aria-hidden="true"
      className={`flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
        on ? 'border-primary bg-primary text-primary-foreground' : disabled ? 'border-border bg-muted' : 'border-border bg-background'
      }`}
    >
      {on && <Check className="size-3.5" strokeWidth={3} />}
    </span>
  );
}

function PlaceRow({ region, place, value, onToggle, t, showRegion = false, locale }) {
  const selectable = isPlaceSelectable(region, place);
  const on = isPlaceSelected(value, place);
  return (
    <li>
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        aria-disabled={!selectable}
        disabled={!selectable}
        onClick={() => onToggle(region, place)}
        data-testid="region-place"
        data-place={place.name}
        data-selectable={selectable ? '1' : '0'}
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
          selectable ? 'text-foreground hover:bg-muted' : 'cursor-not-allowed text-muted-foreground/70'
        }`}
      >
        <Tick on={on} disabled={!selectable} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{place.name}</span>
          {(showRegion || (place.municipality && place.municipality !== place.name)) && (
            <span className="block truncate text-xs text-muted-foreground">
              {[place.municipality && place.municipality !== place.name ? place.municipality : null, showRegion ? regionName(region, locale) : null].filter(Boolean).join(' · ')}
            </span>
          )}
        </span>
        {!selectable && <span className="shrink-0 text-[11px] font-medium">{t('loc.coming_soon', 'Coming soon')}</span>}
      </button>
    </li>
  );
}

export function RegionPicker({ value, onChange }) {
  const { t, locale } = useLocalization();
  const { data: regions, isLoading, isError } = useRegionsQuery();
  const [query, setQuery] = useState('');
  const selectedAreaIds = value?.areaIds ?? [];
  const selectedCityIds = value?.cityIds ?? [];
  // The region of the current selection starts open.
  const [open, setOpen] = useState(() => new Set(selectedAreaIds.concat(value?.areaId ? [value.areaId] : [])));

  const search = useMemo(() => searchRegions(regions ?? [], query), [regions, query]);
  const allPlaces = useMemo(() => (regions ?? []).flatMap((r) => (r.places ?? []).map((p) => ({ ...p, areaId: r.id }))), [regions]);

  function toggleOpen(id) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function chooseRegion(region) {
    if (!region.is_active) return;
    onChange(regionSelection(region));
  }

  function togglePlace(region, place) {
    if (!isPlaceSelectable(region, place)) return;
    const current = value?.kind === 'places' ? selectedCityIds : [];
    const next = current.includes(place.id) ? current.filter((id) => id !== place.id) : [...current, place.id];
    if (!next.length) { onChange(regionSelection(region)); return; }
    onChange(placesSelection(next.map((id) => allPlaces.find((p) => p.id === id)).filter(Boolean), regions));
  }

  const placesLabel = (n) => (n === 1 ? t('loc.place_count_one', '1 place') : fill(t('loc.places_count', '{n} places'), { n }));

  return (
    <div className="space-y-3" data-testid="region-picker">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('loc.search_placeholder', 'Search a region or place')}
          aria-label={t('loc.search_aria', 'Search a region, city, town or village')}
          data-testid="region-search"
          className="h-11 w-full rounded-xl border border-border bg-muted/50 pl-10 pr-10 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary md:text-sm"
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} aria-label={t('loc.clear_search', 'Clear search')} className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
            <X className="size-4" />
          </button>
        )}
      </div>

      {isLoading && <p className="px-1 text-sm text-muted-foreground">{t('loc.loading', 'Loading regions…')}</p>}
      {isError && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">{t('loc.error', 'The regions could not be loaded. Try again later.')}</p>}

      {query.trim() ? (
        <div className="space-y-3" data-testid="region-search-results">
          {search.regions.length === 0 && search.places.length === 0 && (
            <p className="px-1 text-sm text-muted-foreground">{fill(t('loc.no_results', 'No region or place found for "{q}".'), { q: query.trim() })}</p>
          )}
          {search.regions.length > 0 && (
            <div>
              <p className="px-1 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('loc.results_regions', 'Regions')}</p>
              <ul className="space-y-0.5">
                {search.regions.map((region) => (
                  <li key={region.id}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={isRegionSelected(value, region)}
                      aria-disabled={!region.is_active}
                      disabled={!region.is_active}
                      onClick={() => chooseRegion(region)}
                      data-testid="region-search-region"
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${region.is_active ? 'hover:bg-muted' : 'cursor-not-allowed text-muted-foreground/70'}`}
                    >
                      <Tick on={isRegionSelected(value, region)} disabled={!region.is_active} />
                      <span className="flex-1 font-semibold">{fill(t('loc.whole_region', 'All of {region}'), { region: regionName(region, locale) })}</span>
                      {!region.is_active && <span className="text-[11px] font-medium">{t('loc.coming_soon', 'Coming soon')}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {search.places.length > 0 && (
            <div>
              <p className="px-1 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('loc.results_places', 'Places')}</p>
              <ul className="space-y-0.5">
                {search.places.map(({ region, place }) => (
                  <PlaceRow key={place.id} region={region} place={place} value={value} onToggle={togglePlace} t={t} locale={locale} showRegion />
                ))}
              </ul>
              {search.places.length >= 40 && <p className="px-1 pt-1 text-xs text-muted-foreground">{t('loc.more_results', 'Type more to narrow the list.')}</p>}
            </div>
          )}
        </div>
      ) : (
        <ul className="space-y-2" data-testid="region-list">
          {(regions ?? []).map((region) => {
            const expanded = open.has(region.id);
            const name = regionName(region, locale);
            const wholeOn = isRegionSelected(value, region);
            const someOn = (region.places ?? []).some((p) => selectedCityIds.includes(p.id));
            return (
              <li
                key={region.id}
                data-testid="region-row"
                data-region={region.short_name}
                data-active={region.is_active ? '1' : '0'}
                className={`overflow-hidden rounded-2xl ${region.is_active ? 'bg-muted' : 'bg-muted/50'} ${wholeOn || someOn ? 'ring-1 ring-primary/30' : ''}`}
              >
                <div className="flex items-center">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={wholeOn}
                    aria-disabled={!region.is_active}
                    disabled={!region.is_active}
                    onClick={() => chooseRegion(region)}
                    data-testid="region-choose"
                    className={`flex min-w-0 flex-1 items-center gap-3 px-4 py-3.5 text-left text-sm ${region.is_active ? '' : 'cursor-not-allowed'}`}
                  >
                    <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${wholeOn ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground'}`}>
                      <MapPin className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate font-semibold ${region.is_active ? 'text-foreground' : 'text-muted-foreground'}`}>{name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {region.is_active ? placesLabel(region.places?.length ?? 0) : `${t('loc.coming_soon', 'Coming soon')} · ${placesLabel(region.places?.length ?? 0)}`}
                      </span>
                    </span>
                    {wholeOn && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleOpen(region.id)}
                    aria-expanded={expanded}
                    aria-label={fill(t(expanded ? 'loc.hide_places' : 'loc.show_places', expanded ? 'Hide places of {region}' : 'Show places of {region}'), { region: name })}
                    data-testid="region-expand"
                    className="mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-background"
                  >
                    <ChevronDown className={`size-4 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                </div>
                {expanded && (
                  <ul className="space-y-0.5 border-t border-border/60 bg-background/60 p-2" data-testid="region-places">
                    {(region.places ?? []).map((place) => (
                      <PlaceRow key={place.id} region={region} place={place} value={value} onToggle={togglePlace} t={t} locale={locale} />
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
