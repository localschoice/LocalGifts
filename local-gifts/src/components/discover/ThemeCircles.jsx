'use client';

/**
 * Ontdek story circles (brief 04, 30 Nov; refined by brief 1 Dec 2026 #6 / #10). A horizontally scrolling row of fixed-size circles
 * (4.5 visible on a phone) with a thin glossy ring in ONE colour (lighter / darker tones of it) and a narrow white gap; purple for a
 * mixed story; plain light grey once the visitor saw every slide (faded after 18 h, left out of the row after 24 h, coloured again after
 * 36 h). Tapping the PHOTO opens the story viewer from its first slide; tapping the TITLE opens the story's collection page. Unviewed and partially viewed stories come first, then viewed ones (Admin order within
 * both); the order updates when the viewer closes or the page is opened again, a ring turns grey as soon as the last slide is seen
 * (lib/storyViews.js, device only).
 * Stories come from GET /api/lg/discover/themes for the selected region; an empty response renders nothing.
 * Also used on the Give page (brief "Geven | UI & Stories Update V2", Dec 2026): `header` adds a title row (shown only when there are
 * stories), `layout="grid"` lists every available story (its "Bekijk alles" page, incl. ones the row leaves out after 24 h).
 */
import { useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'motion/react';
import { lgCustomerApi } from '@/services/customerApi';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useLocalization } from '@/providers/LocalizationProvider';
import { getServerSnapshot, getSnapshot, isGrey, sortStories, storyStatus, subscribe } from '@/lib/storyViews';
import { ThemeViewer, ringColor, ringGradient, VIEWED_RING } from './ThemeViewer';
import { useWorld } from '@/hooks/useWorld';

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
  // The world is part of the key: Kids pages get Kids-only stories (world=kids is added to the request), never a cached regular list.
  const { world } = useWorld();
  return useQuery({
    queryKey: ['discover-themes', world, areaId, cityId, city, lat, lng],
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

export const collectionHref = (story) => (story?.slug ? `/collections/${story.slug}` : null);

function StoryRing({ story, status, shine, reduceMotion }) {
  const viewed = isGrey(status);
  return (
    <span
      className="relative flex size-[70px] items-center justify-center overflow-hidden rounded-full p-[2.5px]"
      style={{ background: viewed ? VIEWED_RING : ringGradient(story.category) }}
      data-testid="discover-theme-ring"
      data-status={status}
      data-color={viewed ? 'viewed' : ringColor(story.category)}
    >
      <span className="flex size-full items-center justify-center rounded-full bg-background p-[2px]">
        {/* eslint-disable-next-line @next/next/no-img-element -- Admin-chosen cover photo from storage */}
        <img src={story.cover_url ?? story.thumbnail_url} alt="" className="size-full rounded-full object-cover" loading="lazy" />
      </span>
      {/* Optional one-second shine when the row first appears (unviewed stories only, plays once per mount, off for reduced motion). */}
      {shine && !viewed && !reduceMotion && (
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full bg-[linear-gradient(115deg,transparent_35%,rgba(255,255,255,.75)_50%,transparent_65%)]"
          initial={{ x: '-110%' }}
          animate={{ x: '110%' }}
          transition={{ duration: 1, ease: 'easeInOut' }}
          data-testid="discover-theme-shine"
        />
      )}
    </span>
  );
}

export function ThemeCircles({ header = null, layout = 'row', testId = 'discover-themes', label = null }) {
  const grid = layout === 'grid';
  const { t, locale } = useLocalization();
  // Kids world: collection links open the Kids collection page (the server already limits Kids stories to 9 rings of 5 Gifts).
  const { href: worldHref } = useWorld();
  const storyHref = (story) => { const h = collectionHref(story); return h ? worldHref(h) : null; };
  const { data } = useDiscoverThemes();
  const reduceMotion = useReducedMotion();
  const live = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  // While the viewer is open the row keeps the order it had when it opened (re-sorted once the viewer closes); the ring turns grey at
  // once when the last slide is seen (client decision 10 Dec: fully viewed stories become grey immediately).
  const [frozen, setFrozen] = useState(null);
  const [openId, setOpenId] = useState(null);
  // "now" for the 18 / 24 / 36-hour steps: fixed per page view and refreshed when the viewer closes (no ticking clock during render).
  const [now, setNow] = useState(() => Date.now());
  const openerRef = useRef(null);
  const themes = data?.themes ?? [];
  if (!themes.length) return null;
  const snapshot = frozen ?? live;
  const ordered = grid
    ? [...sortStories(themes, snapshot, now), ...themes.filter((s) => storyStatus(snapshot, s, now) === 'removed')]
    : sortStories(themes, snapshot, now);
  if (!ordered.length) return null;
  const pick = (v) => (locale === 'nl' ? v?.nl || v?.en : v?.en || v?.nl) || '';
  const openStory = themes.find((s) => s.id === openId) ?? null;
  // Instagram-style sequence (client 25 Dec): the viewer plays on into the next circle of the row (order frozen while it is open).
  const openPos = openStory ? ordered.findIndex((s) => s.id === openStory.id) : -1;
  const nextStory = openPos >= 0 ? ordered[openPos + 1] ?? null : null;
  const prevStory = openPos > 0 ? ordered[openPos - 1] : null;
  const closeViewer = () => {
    setOpenId(null);
    setFrozen(null);
    setNow(Date.now());
    // Back to the same place on Ontdek: the page never navigated, so only focus returns to the circle (at once: the circle stays
    // mounted, a deferred focus could land after the visitor already moved on).
    openerRef.current?.focus?.({ preventScroll: true });
  };

  return (
    <section aria-label={label ?? t('stories.row_label', 'Inspiration')} data-testid={testId}>
      {header}
      <ul
        className={grid
          ? 'grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-x-2 gap-y-4 px-4 py-1'
          : 'flex gap-2 overflow-x-auto px-4 py-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'}
        data-testid={`${testId}-row`}
      >
        {ordered.map((story) => {
          const name = pick(story.name);
          const raw = storyStatus(live, story, now);
          // the full list shows a story the row left out (24-36 h after it was seen) as seen
          const status = raw === 'removed' ? 'viewed' : raw;
          const href = storyHref(story);
          return (
            <li key={story.id} className={`flex ${grid ? 'w-full' : 'w-[74px] shrink-0'} flex-col items-center gap-1.5 transition-opacity${status === 'faded' ? ' opacity-50' : ''}`} data-testid="discover-theme-item" data-story-id={story.id} data-status={status}>
              <button
                type="button"
                onClick={(e) => { openerRef.current = e.currentTarget; setFrozen(live); setOpenId(story.id); }}
                aria-label={t('stories.open', 'Open {name}').replace('{name}', name)}
                aria-haspopup="dialog"
                data-testid="discover-theme-circle"
                data-category={story.category ?? ''}
                className="rounded-full transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
              >
                <StoryRing story={story} status={status} shine reduceMotion={reduceMotion} />
              </button>
              {href ? (
                <Link
                  href={href}
                  className="block min-h-[2.5em] w-full text-balance break-words text-center text-[11px] font-semibold leading-[1.25] text-foreground [hyphens:auto] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy"
                  data-testid="discover-theme-title"
                >
                  {name}
                </Link>
              ) : (
                <span className="block min-h-[2.5em] w-full text-balance break-words text-center text-[11px] font-semibold leading-[1.25] text-foreground [hyphens:auto]" data-testid="discover-theme-title">{name}</span>
              )}
            </li>
          );
        })}
      </ul>
      {openStory && (
        <ThemeViewer
          key={openStory.id}
          story={openStory}
          collectionHref={storyHref(openStory)}
          onClose={closeViewer}
          onEnd={nextStory ? () => setOpenId(nextStory.id) : closeViewer}
          onStart={prevStory ? () => setOpenId(prevStory.id) : undefined}
        />
      )}
    </section>
  );
}
