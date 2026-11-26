'use client';

/**
 * Give 2.0 / GMC R2 - /give/review: the REAL results (GET /api/lg/give/match3).
 * Overall Top 3 -> per-category Top 3 (tabs; categories with no results are HIDDEN, and the whole section is hidden when
 * none has any) -> optional above-budget alternative (always separate, never in the Top 3) -> honest empty state.
 * "Best match" is only shown when the API says so (best_match_gift_id); level 0 is labelled local discovery, never a match.
 * Broader suggestions run only on an explicit click (broaden=1) and are clearly labelled, with a way back to strict.
 * #72 (24 Nov 2026): a journey that started from a Give Home occasion (deep link with &page=) shows the results in the Discover results
 * layout: the occasion page's title row + hero banner, Discover's category tiles and Location / Filters / Sort pills, "Beschikbaar voor jou"
 * and a 2-column grid of the Discover GiftCard with the existing match badge and a subtle red-check explanation under the Gift.
 * Filters = back to Step 2; category + sort work on the returned matches. Regular Give is unchanged.
 */
import { ChevronDown, ChevronRight, Sparkles, Gift, Info, MapPin, SlidersHorizontal, ArrowUpDown, ShoppingBag, Utensils, Ticket, Flower2 } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/ErrorState';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGive3Store, useGive3StoreHydrated } from '@/stores/give3Store';
import { useGiveStore } from '@/stores/giveStore';
import { useEnsureDefaultGiveReferenceLocation } from '@/hooks/useGive';
import { useGiveTaxonomy3, useGive3Bootstrap, useGive3Match, give3Label } from '@/hooks/useGive3';
import { GiveFrame } from '@/components/give/GiveFrame';
import { formatEuro } from '@/lib/formatCustomer';
import { budgetLabel } from '@/lib/give3Budget';
import { cn } from '@/lib/utils';
import { ITEM, SPRING, TAP, useGive3Enter, useGive3Stagger } from '@/lib/give3Motion';
import { Give3Header } from './Give3Parts';
import { Give3ResultCard, GiveMatchBadge, GiveMatchLine, giveResultTitle } from './Give3ResultCard';
import { Give3ResultChoicesPanel, Give3ResultChoicesRow, useGive3ResultChoices } from './Give3ResultChoices';
import { Give3ResultExplore } from './Give3ResultExplore';
import { useTrackOnce } from '@/lib/tracking';
import { OccasionBanner, OccasionTitleRow } from '@/components/give/OccasionPageScreen';
import { useOccasionPageQuery } from '@/hooks/useOccasionPages';
import { giveOccasionForPage, pick } from '@/lib/occasionPages';
import { GiftCard } from '@/components/discover/GiftCard';
import { useBrowsableCategories } from '@/hooks/useMainCategories';
import { CATEGORY_COLORS, DEFAULT_CATEGORY_COLOR } from '@/lib/categoryColors';
import { track } from '@/lib/tracking';

const MotionLink = motion.create(Link);
const byKey = (list, key) => (list ?? []).find((x) => x.key === key);
const ACTION_BTN = 'flex min-h-11 items-center justify-center rounded-xl px-5 text-[15px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

function Row({ label, children, testId }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-border/60 py-2.5 last:border-0 sm:flex-row sm:gap-4">
      <dt className="w-44 shrink-0 text-sm font-semibold text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-[15px] font-medium text-navy" data-testid={testId}>{children}</dd>
    </div>
  );
}

/** Collapsible "Your choices" so the stored state stays inspectable. */
function ChoicesSummary({ s, tax, referencePoint }) {
  const { t, locale } = useLocalization();
  const L = (item) => give3Label(item, locale);
  const none = t('give3.review.none', 'Not specified');
  const moment = byKey(tax?.moments, s.momentKey);
  const prefLabels = s.preferenceKeys.map((k) => L(byKey(tax?.preferences, k)) || k);
  return (
    <details className="group rounded-2xl border border-border bg-card shadow-xs" data-testid="give3-choices">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 text-[15px] font-bold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
        <span>{t('give3.res.choices', 'Your choices')}</span>
        <span className="flex items-center gap-3">
          <span className="text-sm font-medium text-muted-foreground">{budgetLabel(s.budget, locale)}</span>
          <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <dl className="px-4 pb-2">
        <Row label={t('give1.review.moment', 'Occasion')} testId="give1-rv-moment">{moment ? L(moment) : none}</Row>
        {s.occasionKey && <Row label={t('give3.review.occasion', 'Occasion')} testId="give3-rv-occasion">{L(byKey(tax?.occasions, s.occasionKey)) || s.occasionKey}</Row>}
        <Row label={t('give1.review.prefs', 'Preferences')} testId="give1-rv-prefs">{prefLabels.length ? prefLabels.join(', ') : t('give1.review.everything', 'Everything')}</Row>
        <Row label={t('give3.review.budget', 'Budget')} testId="give3-rv-budget">{s.budget ? budgetLabel(s.budget, locale) : t('give3.review.no_budget', 'Not chosen yet')}</Row>
        <Row label={t('give3.review.location', 'Location')} testId="give3-rv-location">{referencePoint?.label ?? none}</Row>
      </dl>
    </details>
  );
}

// Same column count everywhere (1 / 2 / 3 / 4 across), equal-height rows, so every card has the same size whatever the list holds.
const GRID_CLASS = 'grid auto-rows-fr grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-4';

function CardGrid({ gifts, bestId, categoryOf, prefix, subtleWhy = false }) {
  const stagger = useGive3Stagger(gifts.length, { step: 0.06, max: 0.45, delay: 0.05 });
  // Room for the "why it matches" box is only reserved when at least one card in this list has reasons, so a plain local-discovery list stays compact.
  const reserveReasons = gifts.some((g) => g.match?.sentence || (g.match?.reasons ?? []).length > 0); // #67
  return (
    <motion.ul {...stagger} className={GRID_CLASS}>
      {gifts.map((g) => (
        <motion.li key={g.gift_id} variants={ITEM} className="h-full">
          <Give3ResultCard gift={g} best={g.gift_id === bestId} categoryLabel={categoryOf(g)} testId={`${prefix}-card`} reserveReasons={reserveReasons} subtleWhy={subtleWhy} />
        </motion.li>
      ))}
    </motion.ul>
  );
}

// ─── #72 occasion results: the Discover results layout ───────────────────────────────────────────────────────────────────────────────
const OCC_GRID = 'grid grid-cols-2 items-start gap-3 sm:grid-cols-3 md:gap-5 lg:grid-cols-4'; // the occasion page's own GiftCard grid
const OCC_SORTS = ['relevant', 'price_asc', 'price_desc'];
const OCC_SORT_FALLBACK = { relevant: 'Most relevant', price_asc: 'Price: low to high', price_desc: 'Price: high to low' };
const CAT_ICONS = { shops: ShoppingBag, eat_drink: Utensils, experiences: Ticket, services_care: Flower2 }; // Discover's tile icons
const PILL = 'flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full border border-border bg-background px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const inCategory = (g, id) => g.category_id === id || (g.category_ids ?? []).includes(id);

/** A match card in the shape the Discover GiftCard reads (`id`, `location`), title already in the visitor's language. */
function toDiscoverGift(g, locale) {
  const title = giveResultTitle(g, locale);
  return { ...g, id: g.gift_id, title_en: title, title_nl: title, location: g.business ? { name: g.business.name, city: g.business.city } : null };
}

/** The Discover GiftCard + the existing match badge on its image and the subtle red-check line below it. */
function OccasionGiftCell({ gift, locale, t, testId }) {
  const match = gift.match ?? null;
  return (
    <li
      className="flex flex-col gap-1.5"
      data-testid={testId}
      data-gift-id={gift.gift_id}
      onClickCapture={() => { useGive3Store.getState().setSelectedGift(gift.gift_id, match); track('give_result_clicked', { gift_id: gift.gift_id, best: false, list: 'occasion' }); }}
    >
      <div className="relative">
        <GiftCard gift={toDiscoverGift(gift, locale)} />
        <GiveMatchBadge match={match} t={t} reduce small />
      </div>
      <div className="px-1"><GiveMatchLine match={match} locale={locale} /></div>
    </li>
  );
}

function OccasionResults({ gifts, alt, subtitle, localNote, place, t, locale, activeCat, setActiveCat, onSeeAll }) {
  const { data: categories = [] } = useBrowsableCategories();
  const [sort, setSort] = useState('relevant');
  const [sortOpen, setSortOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const counts = useMemo(() => Object.fromEntries(categories.map((c) => [c.id, gifts.filter((g) => inCategory(g, c.id)).length])), [categories, gifts]);
  const cat = activeCat && counts[activeCat] ? activeCat : null; // a category without results falls back to all
  const visible = useMemo(() => {
    const list = cat ? gifts.filter((g) => inCategory(g, cat)) : [...gifts];
    if (sort === 'price_asc') list.sort((a, b) => (a.price_cents ?? 0) - (b.price_cents ?? 0));
    else if (sort === 'price_desc') list.sort((a, b) => (b.price_cents ?? 0) - (a.price_cents ?? 0));
    return list;
  }, [gifts, cat, sort]);
  const sortLabel = sort === 'relevant' ? t('occasions.sort_label', 'Sort') : t(`occasions.sort.${sort}`, OCC_SORT_FALLBACK[sort]);
  const info = localNote || subtitle;

  return (
    <>
      {categories.length > 0 && (
        <div className="grid grid-cols-4 gap-2 lg:gap-4" role="group" aria-label={t('give3.res.filters', 'Filter results')} data-testid="give3-occ-cats">
          {categories.map((c) => {
            const Icon = CAT_ICONS[c.giftCategory];
            const color = CATEGORY_COLORS[c.giftCategory] ?? DEFAULT_CATEGORY_COLOR;
            const on = cat === c.id;
            const empty = !counts[c.id];
            return (
              <motion.button
                key={c.id}
                type="button"
                whileTap={empty ? undefined : { scale: 0.95 }}
                disabled={empty}
                aria-pressed={on}
                onClick={() => setActiveCat(on ? null : c.id)}
                data-testid={`give3-occ-cat-${c.giftCategory}`}
                className={cn(
                  'flex min-h-21 flex-col items-center justify-center gap-1.5 rounded-2xl px-1 py-2 text-center text-[11px] leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 disabled:opacity-45 lg:h-20 lg:min-h-0 lg:flex-row lg:justify-start lg:gap-3 lg:px-5 lg:text-left lg:text-sm',
                  on ? `${color.on} font-bold text-white shadow-md` : `${color.tint} font-semibold text-navy`
                )}
              >
                {Icon && <Icon className={cn('size-6', on ? 'text-white' : color.icon)} aria-hidden="true" />}
                <span>{c.name}</span>
              </motion.button>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-2 lg:ml-auto lg:w-[34rem]" data-testid="give3-occ-pills">
        <Link href="/give/location" className={PILL} data-testid="give3-occ-location">
          <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">{place || t('discover.set_location', 'Set location')}</span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
        {/* Filters = the existing way back to Step 2 ("Wijzig je keuzes"), so preferences stay where they live */}
        <Link href="/give/edit" className={cn(PILL, 'flex-none')} data-testid="give3-occ-filters" aria-label={t('give3.res.edit', 'Change your choices')}>
          <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{t('discover.filters', 'Filters')}</span>
        </Link>
        <div className="relative min-w-0 flex-none">
          <button type="button" onClick={() => setSortOpen((v) => !v)} aria-expanded={sortOpen} aria-haspopup="listbox" className={cn(PILL, 'w-full max-w-[11rem]', sort !== 'relevant' && 'border-primary text-primary')} data-testid="give3-occ-sort">
            <ArrowUpDown className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{sortLabel}</span>
          </button>
          {sortOpen && (
            <ul role="listbox" aria-label={t('occasions.sort_label', 'Sort')} className="absolute right-0 z-30 mt-2 w-52 overflow-hidden rounded-2xl bg-background p-1 shadow-xl ring-1 ring-black/5">
              {OCC_SORTS.map((v) => (
                <li key={v} role="option" aria-selected={sort === v}>
                  <button type="button" onClick={() => { setSort(v); setSortOpen(false); }} className={cn('block min-h-10 w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-muted', sort === v ? 'font-semibold text-primary' : 'text-foreground')} data-testid={`give3-occ-sort-${v}`}>
                    {t(`occasions.sort.${v}`, OCC_SORT_FALLBACK[v])}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <section aria-labelledby="give3-top-h" className="space-y-3 scroll-mt-40" data-testid="give3-top">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-1.5">
            <h2 id="give3-top-h" className="flex min-w-0 items-center gap-2 text-lg font-extrabold leading-tight tracking-tight text-navy lg:text-2xl" data-testid="give3-heading" data-mode="occasion">
              <Gift className="size-5 shrink-0 text-primary" aria-hidden="true" />{t('give3.res.available', 'Available for you')}
            </h2>
            {info && (
              <button type="button" onClick={() => setInfoOpen((v) => !v)} aria-expanded={infoOpen} aria-controls="give3-occ-info" aria-label={info} className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="give3-occ-info-btn">
                <Info className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <button type="button" onClick={() => { setSort('relevant'); onSeeAll(); }} className="flex min-h-11 shrink-0 items-center gap-0.5 text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="give3-occ-all">
            {t('discover.see_all', 'View all')} <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
        {info && (infoOpen || localNote) && <p id="give3-occ-info" className="text-sm text-muted-foreground" data-testid={localNote ? 'give3-local-note' : 'give3-subtitle'}>{info}</p>}
        <ul className={OCC_GRID} data-testid="give3-occ-grid">
          {visible.map((g) => <OccasionGiftCell key={g.gift_id} gift={g} locale={locale} t={t} testId="give3-occ-card" />)}
        </ul>
      </section>

      {alt && (
        <section aria-labelledby="give3-alt-h" className="space-y-3" data-testid="give3-alt">
          <h2 id="give3-alt-h" className="text-lg font-extrabold text-navy lg:text-xl">{t('give3.res.also_title', 'Maybe also interesting')}</h2>
          <p className="text-[15px] font-medium text-navy" data-testid="give3-alt-text">
            {t('give3.res.also_extra', 'For {amount} extra this is also a suitable option.').replace('{amount}', formatEuro(alt.overrun_cents))}
          </p>
          <ul className={OCC_GRID}><OccasionGiftCell gift={alt} locale={locale} t={t} testId="give3-alt-card" /></ul>
        </section>
      )}
    </>
  );
}

export function Give3ResultsScreen() {
  const { t, locale } = useLocalization();
  const router = useRouter();
  const hydrated = useGive3StoreHydrated();
  const s = useGive3Store();
  const referencePoint = useGiveStore((st) => st.referencePoint);
  const radiusKm = useGiveStore((st) => st.radiusKm);
  const [broaden, setBroaden] = useState(false);
  const enter = useGive3Enter();
  // The category tab survives a trip to Gift Details and Back (stored with the other Give answers).
  const activeCat = s.resultsCategoryId;
  const setActiveCat = (id) => s.setResultsCategory(id);

  useEnsureDefaultGiveReferenceLocation();
  const { data: tax } = useGiveTaxonomy3();
  useGive3Bootstrap(tax);
  const missingBudget = hydrated && !s.budget;
  const missingMoment = hydrated && !s.momentKey; // LocalGifts 1.0: results are always for one Moment
  const q = useGive3Match(s, { referencePoint, radiusKm }, { broaden, enabled: hydrated && !!tax });
  const occasionMode = !!s.occasionPage && !!s.occasionKey && giveOccasionForPage(s.occasionPage) === s.occasionKey; // #72
  const occPage = useOccasionPageQuery(occasionMode ? s.occasionPage : null);
  const occasion = occasionMode ? occPage.data?.occasion ?? null : null; // the API answers { occasion, gifts }
  const data = q.data;

  const mode = data?.result_mode;
  const level = data?.relevance_level ?? 0;
  const top3 = data?.overall_top3 ?? [];
  const cats = data?.top3_by_category ?? [];
  const catLabel = (c) => (locale === 'nl' ? c.label_nl : c.label_en) || c.label_en || c.label_nl;
  const catById = Object.fromEntries(cats.map((c) => [c.id, c]));
  const categoryOf = (g) => (catById[g.category_id] ? catLabel(catById[g.category_id]) : undefined);
  const catsWithResults = cats.filter((c) => (c.results ?? []).length > 0);
  // null = "Top picks" (the overall Top 3); otherwise one main category. A category that no longer has results falls back to Top picks.
  const current = catsWithResults.find((c) => c.id === activeCat) ?? null;
  const showFilters = catsWithResults.length >= 2; // with a single category the filter would only repeat the same list
  const bestId = data?.best_match_gift_id ?? null;
  const alt = data?.above_budget_alternative ?? null;
  const emptyActions = data?.empty_state_actions ?? [];
  const showEmpty = !!data?.empty_state_code;

  let heading = t('give3.res.best_title', 'Best matches for you');
  if (level === 0 || mode === 'local_discovery') heading = t('give3.res.local_title', 'Gifts near you');
  else if (!bestId) heading = t('give3.res.good_title', 'Good local options');
  if (occasionMode) heading = t('give3.res.available', 'Available for you');

  const choiceItems = useGive3ResultChoices(s, tax, referencePoint);
  const place = referencePoint?.label ?? '';
  const total = data?.total_matches ?? top3.length;
  const explore = data?.explore_more ?? [];
  const localOnly = level === 0 || mode === 'local_discovery';
  const relItem = choiceItems.find((c) => c.kind === 'relationship');
  const firstWish = choiceItems.find((c) => c.kind === 'moment');
  // The place line only renders once the place is known (it used to read "near  for Holidays" while loading).
  const subtitle = localOnly
    ? t('give3.res.local_note', 'General local discovery - not a personal match.')
    : !place
      ? ''
      : firstWish
        ? t('give1.res.sub_moment', 'Curated gifts near {place} for {wish}').replace('{place}', place).replace('{wish}', firstWish.label)
        : t('give3.res2.sub_plain', 'Curated gifts near {place}').replace('{place}', place);
  const foundKey = total === 1 ? 'give3.res2.found_one' : 'give3.res2.found_many';
  const foundFallback = total === 1 ? 'Found {n} gift in {place}' : 'Found {n} gifts in {place}';
  const foundParts = t(foundKey, foundFallback).split(/(\{n\}|\{place\})/);
  const bannerKey = localOnly ? (total === 1 ? 'give3.res2.banner_local_one' : 'give3.res2.banner_local_many') : (total === 1 ? 'give3.res2.banner_one' : 'give3.res2.banner_many');
  const bannerFallback = localOnly ? (total === 1 ? '{n} local gift' : '{n} local gifts') : (total === 1 ? '{n} gift tailored for {who}' : '{n} gifts tailored for {who}');
  const bannerTitle = t(bannerKey, bannerFallback).replace('{n}', total).replace('{who}', relItem?.label ?? t('give3.res2.banner_who_you', 'you'));
  // #72: every returned match once (overall Top 3, then the category Top 3s, then "more to explore"), in the API's order.
  const occGifts = useMemo(() => {
    if (!occasionMode || !data) return [];
    const seen = new Set();
    return [...(data.overall_top3 ?? []), ...(data.top3_by_category ?? []).flatMap((c) => c.results ?? []), ...(data.explore_more ?? [])]
      .filter((g) => (seen.has(g.gift_id) ? false : seen.add(g.gift_id)));
  }, [occasionMode, data]);
  const seeAll = () => {
    setActiveCat(null);
    document.getElementById('give3-top-h')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useTrackOnce('give_results_shown', { total_matches: total, result_mode: mode ?? null, relevance_level: level, empty: showEmpty, broaden }, !!data); // tracking option B
  // A results search needs a budget; send the visitor to the one question that is mandatory.
  useEffect(() => {
    if (missingMoment) router.replace('/give/wish');
    else if (missingBudget) router.replace('/give/personalise#budget');
  }, [missingMoment, missingBudget, router]);
  if (missingMoment || missingBudget) return null;

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-full bg-gradient-to-b from-accent/60 via-background to-background lg:from-accent/40">
      <Give3Header current="results" backHref="/give/personalise" stepper={!occasionMode} />
      <GiveFrame className="max-w-[1200px] lg:px-8">
        <div className="mx-auto flex flex-col gap-4 lg:gap-4">
          {occasion && (
            <div className="-mt-2 space-y-1" data-testid="give3-occasion-hero" data-page={s.occasionPage}>
              <OccasionTitleRow title={pick(occasion.title, locale)} onBack={() => router.push('/give/personalise')} t={t} />
              <OccasionBanner occasion={occasion} locale={locale} t={t} />
            </div>
          )}
          {data && !showEmpty && !occasionMode && (
            <>
              {place && <motion.p {...enter(0)} className="mx-auto hidden items-center gap-2 rounded-full bg-background px-4 py-1.5 text-sm text-navy shadow-sm ring-1 ring-black/5 lg:flex" data-testid="give3-found">
                <Sparkles className="size-4 text-primary" aria-hidden="true" />
                <span>{foundParts.map((p, i) => (p === '{n}' ? <strong key={i} className="font-extrabold text-primary">{total}</strong> : p === '{place}' ? <span key={i}>{place}</span> : <span key={i}>{p}</span>))}</span>
              </motion.p>}
              <motion.div {...enter(0)} className="flex items-center gap-3 rounded-2xl bg-background p-3.5 shadow-sm ring-1 ring-primary/10 lg:hidden" data-testid="give3-banner">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-primary"><Gift className="size-5" aria-hidden="true" /></span>
                <div className="min-w-0">
                  <p className="text-base font-extrabold leading-tight text-navy">{bannerTitle}</p>
                  {place && <p className="truncate text-xs text-muted-foreground">{t('give3.res2.banner_sub', 'Curated matching preferences in {place}').replace('{place}', place)}</p>}
                </div>
              </motion.div>
            </>
          )}
          {!occasionMode && <Give3ResultChoicesPanel items={choiceItems} />}
          {!occasionMode && <Give3ResultChoicesRow items={choiceItems} />}

          <AnimatePresence mode="popLayout" initial={false}>
            {(q.isLoading || !hydrated) && (
              <motion.div key="skeleton" exit={{ opacity: 0, transition: { duration: 0.2 } }} className={occasionMode ? OCC_GRID : GRID_CLASS} data-testid="give3-loading" aria-busy="true">
                {occasionMode
                  ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-[3/4] w-full rounded-2xl" />)
                  : [0, 1, 2].map((i) => <Skeleton key={i} className="h-[360px] w-full rounded-2xl" />)}
              </motion.div>
            )}
          </AnimatePresence>

          {q.isError && (
            <ErrorState
              title={t('give3.res.error_title', 'Could not load your gifts')}
              message={t('give3.res.error_text', 'Please check your connection and try again.')}
              onRetry={() => q.refetch()}
            />
          )}

          {occasionMode && data && !showEmpty && occGifts.length > 0 && (
            <OccasionResults
              gifts={occGifts}
              alt={alt}
              subtitle={subtitle}
              localNote={localOnly ? subtitle : ''}
              place={place}
              t={t}
              locale={locale}
              activeCat={activeCat}
              setActiveCat={setActiveCat}
              onSeeAll={() => { setActiveCat(null); document.getElementById('give3-top-h')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
            />
          )}
          {data && data.broadened && occasionMode && !showEmpty && (
            <div role="status" data-testid="give3-broadened" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-navy">
              <span>{t('give3.res.broadened', 'Broader suggestions - not everything matches all your choices')}</span>
              <button type="button" onClick={() => setBroaden(false)} data-testid="give3-strict" className="min-h-11 font-bold text-foreground underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                {t('give3.res.back_strict', 'Back to strict search')}
              </button>
            </div>
          )}
          {data && !showEmpty && top3.length > 0 && !occasionMode && (
            <section aria-labelledby="give3-top-h" className="space-y-3 scroll-mt-40" data-testid="give3-top">
              <motion.div {...enter(0.04)} className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  {occasionMode ? (
                    <h2 id="give3-top-h" className="flex items-center gap-2 text-xl font-extrabold leading-tight tracking-tight text-navy lg:text-2xl" data-testid="give3-heading" data-mode="occasion">
                      <Gift className="size-5 text-primary" aria-hidden="true" />{heading}
                    </h2>
                  ) : (
                    <h1 id="give3-top-h" className="text-2xl font-extrabold leading-tight tracking-tight text-navy lg:text-[28px] lg:leading-[1.15]" data-testid="give3-heading">{heading}</h1>
                  )}
                  {localOnly
                    ? <p className="text-sm text-muted-foreground" data-testid="give3-local-note">{subtitle}</p>
                    : <p className="hidden text-sm text-muted-foreground lg:block" data-testid="give3-subtitle">{subtitle}</p>}
                </div>
                <MotionLink href="/give/edit" whileTap={TAP} data-testid="give3-edit-m" className="flex min-h-11 shrink-0 items-center text-sm font-bold text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:hidden">
                  {t('give3.res.edit', 'Edit choices')}
                </MotionLink>
              </motion.div>
              {data.broadened && (
                <motion.div {...enter(0)} role="status" data-testid="give3-broadened" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-navy">
                  <span>{t('give3.res.broadened', 'Broader suggestions - not everything matches all your choices')}</span>
                  <button type="button" onClick={() => setBroaden(false)} data-testid="give3-strict" className="min-h-11 font-bold text-foreground underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    {t('give3.res.back_strict', 'Back to strict search')}
                  </button>
                </motion.div>
              )}

              {/* ONE list with filters on top: "Top picks" (the overall Top 3) or one main Business category (its own Top 3). */}
              {showFilters && (
                <motion.div {...enter(0.08)} role="tablist" aria-label={t('give3.res.filters', 'Filter results')} className="-mx-6 flex gap-2 overflow-x-auto px-6 pb-1 lg:mx-0 lg:px-0" data-testid="give3-filters">
                  {[{ id: null, label: t('give3.res.filter_all', 'Top picks'), n: top3.length, slug: 'all' }, ...catsWithResults.map((c) => ({ id: c.id, label: catLabel(c), n: c.results.length, slug: c.slug }))].map((f) => {
                    const on = (current?.id ?? null) === f.id;
                    return (
                      <motion.button
                        key={f.slug}
                        type="button"
                        role="tab"
                        id={`give3-tab-${f.slug}`}
                        aria-selected={on}
                        aria-controls="give3-panel"
                        tabIndex={on ? 0 : -1}
                        onClick={() => setActiveCat(f.id)}
                        whileTap={TAP}
                        data-testid={`give3-tab-${f.slug}`}
                        className={cn(
                          'relative min-h-11 shrink-0 rounded-full border px-4 text-sm lg:min-h-10 font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                          on ? 'border-primary text-primary-foreground shadow-sm' : 'border-border bg-background text-navy hover:bg-accent'
                        )}
                      >
                        {on && <motion.span layoutId="give3-filter-pill" transition={SPRING} style={{ borderRadius: 9999 }} className="absolute inset-0 bg-primary" aria-hidden="true" />}
                        <span className="relative">
                          {f.label} <span className={cn('font-medium', on ? 'text-primary-foreground/80' : 'text-muted-foreground')}>({f.n})</span>
                        </span>
                      </motion.button>
                    );
                  })}
                </motion.div>
              )}
              <div role="tabpanel" id="give3-panel" aria-labelledby={`give3-tab-${current?.slug ?? 'all'}`} data-testid="give3-panel" className="relative">
                <AnimatePresence mode="popLayout">
                  <motion.div key={current?.id ?? 'all'} exit={{ opacity: 0, transition: { duration: 0.15 } }}>
                    {current
                      ? <CardGrid gifts={current.results} bestId={null} categoryOf={() => catLabel(current)} prefix="give3-cat" subtleWhy={occasionMode} />
                      : <CardGrid gifts={top3} bestId={bestId} categoryOf={categoryOf} prefix="give3-top" subtleWhy={occasionMode} />}
                  </motion.div>
                </AnimatePresence>
              </div>
            </section>
          )}

          {data && alt && !occasionMode && (
            <motion.section {...enter(0.1)} aria-labelledby="give3-alt-h" className="space-y-3" data-testid="give3-alt">
              <h2 id="give3-alt-h" className="text-xl font-extrabold text-navy">{t('give3.res.also_title', 'Maybe also interesting')}</h2>
              <p className="text-[15px] font-medium text-navy" data-testid="give3-alt-text">
                {t('give3.res.also_extra', 'For {amount} extra this is also a suitable option.').replace('{amount}', formatEuro(alt.overrun_cents))}
              </p>
              <ul className={GRID_CLASS}>
                <li className="h-full">
                  <Give3ResultCard gift={alt} categoryLabel={categoryOf(alt)} testId="give3-alt-card" />
                </li>
              </ul>
            </motion.section>
          )}

          {data && showEmpty && (
            <motion.section {...enter(0.05)} aria-labelledby="give3-empty-h" className="space-y-3 rounded-2xl border border-border bg-card px-5 py-6" data-testid="give3-empty">
              {data.broadened && (
                <p role="status" className="text-sm font-semibold text-muted-foreground">{t('give3.res.broadened', 'Broader suggestions - not everything matches all your choices')}</p>
              )}
              <h1 id="give3-empty-h" className="text-2xl font-extrabold text-navy">{t('give3.res.empty_title', 'No suitable gifts found')}</h1>
              <p className="text-base text-muted-foreground">{t('give3.res.empty_text', 'We currently have no gifts that match all your choices.')}</p>
              <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:flex-wrap">
                {emptyActions.includes('adjust_budget') && (
                  <Link href="/give/edit" data-testid="give3-act-budget" className={cn(ACTION_BTN, 'bg-primary text-primary-foreground')}>{t('give3.res.act_budget', 'Adjust your budget')}</Link>
                )}
                {emptyActions.includes('change_preferences') && (
                  <Link href="/give/edit" data-testid="give3-act-prefs" className={cn(ACTION_BTN, 'border border-border bg-background text-navy')}>{t('give3.res.act_prefs', 'Change your preferences')}</Link>
                )}
                {emptyActions.includes('broaden') && !broaden && (
                  <button type="button" onClick={() => setBroaden(true)} data-testid="give3-act-broaden" className={cn(ACTION_BTN, 'border border-border bg-background text-navy')}>{t('give3.res.act_broaden', 'See broader suggestions')}</button>
                )}
                {broaden && (
                  <button type="button" onClick={() => setBroaden(false)} data-testid="give3-strict" className={cn(ACTION_BTN, 'border border-border bg-background text-navy')}>{t('give3.res.back_strict', 'Back to strict search')}</button>
                )}
                {emptyActions.includes('discover') && (
                  <Link href="/discover" data-testid="give3-act-discover" className={cn(ACTION_BTN, 'border border-border bg-background text-navy')}>{t('give3.res.act_discover', 'Discover LocalGifts')}</Link>
                )}
              </div>
            </motion.section>
          )}
          {data && !showEmpty && !occasionMode && <Give3ResultExplore gifts={explore} categoryOf={categoryOf} onSeeAll={seeAll} />}
          {data && !occasionMode && (
            <div className="pt-2"><ChoicesSummary s={s} tax={tax} referencePoint={referencePoint} /></div>
          )}
        </div>
      </GiveFrame>
    </div>
    </MotionConfig>
  );
}
