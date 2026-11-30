'use client';

/**
 * Discover theme circles (client brief 04, 30 Nov 2026). A swipeable row of round, category-coloured theme circles at the top of
 * Discover; tapping one opens the full-screen post viewer (ThemeViewer) on that theme's first post. Themes come from
 * GET /api/lg/discover/themes for the selected region: the region picked in the Discover store when it holds one, else the current
 * location (city label + reference point), which the server maps to its region. The server only returns themes that still have at
 * least one available post, so an empty response renders nothing.
 */
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useLocalization } from '@/providers/LocalizationProvider';
import { ThemeViewer, ringColor } from './ThemeViewer';

/** Region query for the themes endpoint. The region selection may live under a few shapes; unknown ones fall back to the location. */
export function themeRegionParams(s) {
  const region = s.region ?? s.selectedRegion ?? null;
  const areaId = s.areaId ?? region?.areaId ?? region?.area_id ?? null;
  const cityId = s.cityId ?? region?.cityId ?? region?.city_id ?? null;
  const ref = s.referencePoint ?? s.defaultReferencePoint ?? null;
  const out = {};
  if (areaId) out.area_id = areaId;
  if (cityId) out.city_id = cityId;
  if (ref?.label) out.city = ref.label;
  if (ref?.lat != null && ref?.lng != null) { out.lat = ref.lat; out.lng = ref.lng; }
  return out;
}

export function useDiscoverThemes() {
  // Primitive selectors only, so the store never hands back a new object per render.
  const areaId = useDiscoverStore((s) => themeRegionParams(s).area_id ?? null);
  const cityId = useDiscoverStore((s) => themeRegionParams(s).city_id ?? null);
  const city = useDiscoverStore((s) => themeRegionParams(s).city ?? null);
  const lat = useDiscoverStore((s) => themeRegionParams(s).lat ?? null);
  const lng = useDiscoverStore((s) => themeRegionParams(s).lng ?? null);
  // Wait for the region / location to resolve (useEnsureDefaultReferenceLocation), so the first request already carries it
  // instead of an unscoped one that is then replaced (and re-mounts the row).
  const ready = useDiscoverStore((s) => Boolean(s.referencePoint));
  return useQuery({
    queryKey: ['discover-themes', areaId, cityId, city, lat, lng],
    queryFn: () => {
      const params = {};
      if (areaId) params.area_id = areaId;
      if (cityId) params.city_id = cityId;
      if (city) params.city = city;
      if (lat != null && lng != null) { params.lat = lat; params.lng = lng; }
      return lgCustomerApi.discoverThemes(params).then((res) => res.data);
    },
    enabled: ready,
    staleTime: 60_000,
  });
}

export function ThemeCircles() {
  const { t, locale } = useLocalization();
  const { data } = useDiscoverThemes();
  const [openAt, setOpenAt] = useState(null);
  const openerRef = useRef(null);
  const themes = data?.themes ?? [];
  if (!themes.length) return null;
  const pick = (v) => (locale === 'nl' ? v?.nl || v?.en : v?.en || v?.nl) || '';

  return (
    <section aria-label={t('themes.row_label', 'Themes')} data-testid="discover-themes">
      <ul
        className="flex gap-3 overflow-x-auto px-4 py-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:gap-5"
        data-testid="discover-themes-row"
      >
        {themes.map((theme, i) => {
          const name = pick(theme.name);
          return (
            <li key={theme.id} className="shrink-0">
              <button
                type="button"
                onClick={(e) => { openerRef.current = e.currentTarget; setOpenAt(i); }}
                aria-label={t('themes.open', 'Open theme {name}').replace('{name}', name)}
                aria-haspopup="dialog"
                data-testid="discover-theme-circle"
                data-category={theme.category ?? ''}
                className="group flex w-[72px] flex-col items-center gap-1.5 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 lg:w-[84px]"
              >
                <span
                  className="flex size-[68px] items-center justify-center rounded-full border-[2.5px] bg-background p-[3px] transition-transform group-active:scale-95 lg:size-20"
                  style={{ borderColor: ringColor(theme.category) }}
                  data-testid="discover-theme-ring"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- Admin-chosen theme thumbnail or Gift photo from storage */}
                  <img src={theme.thumbnail_url} alt="" className="size-full rounded-full object-cover" loading="lazy" />
                </span>
                <span className="w-full truncate text-center text-[11px] font-semibold leading-tight text-foreground lg:text-xs">{name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {openAt !== null && (
        <ThemeViewer
          themes={themes}
          startTheme={openAt}
          regionName={pick(data?.area?.name)}
          onClose={() => {
            setOpenAt(null);
            // Back to the same place on Discover: the page never navigated, so only focus has to return to the circle. Done at once (the
            // circle stays mounted): a deferred focus could land after the visitor already moved on to another circle.
            openerRef.current?.focus?.({ preventScroll: true });
          }}
        />
      )}
    </section>
  );
}
