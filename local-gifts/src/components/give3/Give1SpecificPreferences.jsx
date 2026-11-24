'use client';

/**
 * Give 1.0 Step 2 - "Specifieke voorkeuren" (06 Nov Give brief sections 04, 04A, 05, 06; counts rule 10 Nov 2026).
 * Three independent, collapsed-by-default rows - Met wie?, Aanbod, Locatie & kenmerken - plus the "Jouw selectie" summary.
 *  - Every option comes from the Admin taxonomy (taxonomy.step2); nothing is hard-coded here.
 *  - Each selectable specific option shows its live count from GET /api/lg/give/counts3 (same rules as the results). No count on
 *    "Alles", headers, "More" controls or the CTA. While a count is loading nothing is shown (never a guessed 0); a confirmed 0 shows (0).
 *  - Aanbod shows only the A-D groups the main interests point to; cuisines and diet only under Eten & drinken; "Laat ze zelf kiezen"
 *    forces Gift Credit. Choices that become invisible are pruned (no hidden filter).
 */
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, MapPin, Check, LocateFixed, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGive3Store } from '@/stores/give3Store';
import { useGiveStore } from '@/stores/giveStore';
import { give3Label, useGive3Counts } from '@/hooks/useGive3';
import { visibleOfferGroups, isFoodVisible, letThemChoose, effectiveStep2 } from '@/lib/give3Step2';
import { GIVE3_BUDGET_BANDS } from '@/lib/give3Budget';
import { cn } from '@/lib/utils';
import { useGeolocation } from '@/hooks/useGeolocation';

const FIRST_CUISINES = 8;
// ONE MASTER 13 Nov §04: the five features shown first; the rest sits under "Meer kenmerken".
const FIRST_FEATURES = [['accessibility', 'wheelchair'], ['environment', 'water'], ['environment', 'beach'], ['environment', 'city_centre'], ['facility', 'terrace']];
const RADII = [5, 10, 25, null]; // km; null = no radius limit

function CountChip({ label, count, selected, disabled, onClick, testId, showCount = true }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        'inline-flex min-h-10 items-center gap-1 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-45',
        selected ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-navy hover:bg-muted/50'
      )}
    >
      {selected && <Check className="size-3.5 stroke-[3]" aria-hidden="true" />}
      <span>{label}</span>
      {showCount && count != null && <span className="text-xs font-medium text-muted-foreground" data-testid={testId ? `${testId}-count` : undefined}>({count})</span>}
    </button>
  );
}

function Row({ id, title, summary, open, onToggle, children }) {
  return (
    <section className="rounded-2xl bg-card shadow-sm ring-1 ring-black/5" data-testid={`give1-acc-${id}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`give1-acc-panel-${id}`}
        onClick={onToggle}
        className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl"
      >
        <span className="min-w-0">
          <span className="block text-[15px] font-extrabold text-navy">{title}</span>
          {summary && <span className="block truncate text-xs text-muted-foreground">{summary}</span>}
        </span>
        <ChevronDown className={cn('size-5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={`give1-acc-panel-${id}`}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="space-y-4 px-4 pb-4">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function Group({ title, children }) {
  return (
    <div className="space-y-2">
      {title && <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{title}</p>}
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function Give1SpecificPreferences({ taxonomy }) {
  // UI-C02 (16 Nov): the three advanced groups sit behind one collapsed, optional "Nog specifieker zoeken?" row.
  const [moreOpen, setMoreOpen] = useState(false);
  const { t, locale } = useLocalization();
  const answers = useGive3Store();
  const { step2, giftType, preferenceKeys, toggleStep2, clearStep2, setGiftType, pruneStep2 } = answers;
  const referencePoint = useGiveStore((s) => s.referencePoint);
  const radiusKm = useGiveStore((s) => s.radiusKm);
  const giveLoc = useMemo(() => ({ referencePoint, radiusKm }), [referencePoint, radiusKm]);
  const tax = taxonomy?.step2;
  const L = (item) => give3Label(item, locale);
  const [open, setOpen] = useState({});
  const [moreCuisines, setMoreCuisines] = useState(false);
  const [moreFeatures, setMoreFeatures] = useState(false);
  const [openGroups, setOpenGroups] = useState({});
  const [showDiet, setShowDiet] = useState(false);
  const applyReferencePoint = useGiveStore((s) => s.applyReferencePoint);
  const defaultReferencePoint = useGiveStore((s) => s.defaultReferencePoint);
  const setRadiusKm = useGiveStore((s) => s.setRadiusKm);
  const nearMe = useGiveStore((s) => s.nearMeActive);
  const [geoError, setGeoError] = useState(null);
  // Inline location (no extra page): Haarlem / near me / radius. Near me only after the browser grants a usable position.
  const { locate, locating } = useGeolocation({
    onSuccess: ({ lat, lng, label }) => { setGeoError(null); applyReferencePoint({ label: label || t('give.location.near_me', 'Near me'), lat, lng }, { nearMe: true }); },
    onError: (message) => setGeoError(message),
  });

  // No hidden filters: drop choices that are no longer visible when the main interests change.
  useEffect(() => { if (tax) pruneStep2(tax); }, [tax, preferenceKeys, pruneStep2]);

  const { data: countsData, isError: countsError } = useGive3Counts(answers, giveLoc, { enabled: !!tax });
  const momentLabel = (() => {
    const occ = answers.occasionKey ? (taxonomy?.occasions ?? []).find((o) => o.key === answers.occasionKey) : null;
    const mom = answers.momentKey ? (taxonomy?.moments ?? []).find((m) => m.key === answers.momentKey) : null;
    return occ ? give3Label(occ, locale) : mom ? give3Label(mom, locale) : null;
  })();
  const counts = countsData?.counts;
  const countOf = (dim, key) => (countsError ? null : counts?.[dim]?.[key] ?? null);

  if (!tax || !(tax.who?.length || tax.offer_groups?.length || tax.environment?.length)) return null;

  const groups = visibleOfferGroups(tax, preferenceKeys);
  const food = isFoodVisible(tax, preferenceKeys);
  const ltc = letThemChoose(preferenceKeys);
  const { selection, giftType: effGiftType } = effectiveStep2(step2, giftType, tax, preferenceKeys);
  const sel = (dim, key) => selection[dim].includes(key);
  const toggleOpen = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const chips = (dim, list, prefix) => list.map((o) => (
    <CountChip key={o.key} label={L(o)} count={countOf(dim, o.key)} selected={sel(dim, o.key)} onClick={() => toggleStep2(dim, o.key)} testId={`${prefix}-${o.key}`} />
  ));
  const labelsOf = (dim, list) => list.filter((o) => sel(dim, o.key)).map(L);
  const allOffers = groups.flatMap((g) => g.offers);
  const cuisineList = tax.cuisines ?? [];
  const shownCuisines = moreCuisines ? cuisineList : cuisineList.slice(0, FIRST_CUISINES);
  const typeLabel = { value: t('give1.s2.type_value_long', 'Gift Credit — Choice'), offer: t('give1.s2.type_offer_long', 'Surprise — Chosen for You') };

  const whoSummary = labelsOf('who', tax.who ?? []).join(' · ');
  const offerSummary = [
    ...labelsOf('offer', allOffers),
    ...labelsOf('cuisine', cuisineList),
    ...labelsOf('diet', tax.diets ?? []),
    ...(effGiftType ? [typeLabel[effGiftType]] : []),
  ].join(' · ');
  const radiusLabel = radiusKm ? `${radiusKm} km` : null;
  const placeSummary = [
    [referencePoint?.label, radiusLabel].filter(Boolean).join(' · ') || null,
    ...labelsOf('environment', tax.environment ?? []),
    ...labelsOf('accessibility', tax.accessibility ?? []),
    ...labelsOf('facility', tax.facilities ?? []),
    ...labelsOf('service', tax.services ?? []),
  ].filter(Boolean).join(' · ');

  // Jouw selectie: derived from exactly the active state (brief section 06). "Alles" cuisine is simply omitted.
  const band = GIVE3_BUDGET_BANDS.find((b) => b.key === answers.budget?.bandKey);
  const interests = (taxonomy.preferences ?? []).filter((p) => !p.is_all && (preferenceKeys ?? []).includes(p.key)).map(L);
  const summary = [
    momentLabel,
    band ? (locale === 'nl' ? band.nl : band.en) : null,
    interests.length ? interests.join(', ') : t('give1.s2.everything', 'Everything'),
    whoSummary || null,
    offerSummary || null,
    placeSummary || null,
  ].filter(Boolean);

  return (
    <div className="space-y-2.5" data-testid="give1-specific">
      <button
        type="button"
        onClick={() => setMoreOpen((v) => !v)}
        aria-expanded={moreOpen}
        aria-controls="give1-more-panel"
        className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-2.5 text-left shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        data-testid="give1-more-toggle"
      >
        <span className="min-w-0">
          <span className="block text-[15px] font-extrabold text-navy">{t('give1.c02.more_title', 'Search more specifically?')}</span>
          <span className="block text-xs text-muted-foreground">{t('give1.c02.more_sub', 'Who with, offer, location & features · Optional')}</span>
        </span>
        <ChevronDown className={cn('size-5 shrink-0 text-muted-foreground transition-transform', moreOpen && 'rotate-180')} aria-hidden="true" />
      </button>

      {moreOpen && (
      <div id="give1-more-panel" className="space-y-2.5" data-testid="give1-more-panel">

      <Row id="who" title={t('give1.s2.who', 'Who with?')} summary={whoSummary} open={!!open.who} onToggle={() => toggleOpen('who')}>
        <Group>{chips('who', tax.who ?? [], 's2-who')}</Group>
      </Row>

      <Row id="offer" title={t('give1.s2.offer', 'Offer')} summary={offerSummary} open={!!open.offer} onToggle={() => toggleOpen('offer')}>
        {/* One applicable group: its chips directly. Several: compact headings, a group opens on request (and stays open while it holds a
            choice, so an active filter is never hidden). Cuisines and diet live inside Eten & drinken only. */}
        {groups.map((g) => {
          const single = groups.length === 1;
          const hasChoice = g.offers.some((o) => sel('offer', o.key)) || (g.key === 'A' && (selection.cuisine.length > 0 || selection.diet.length > 0));
          const expanded = single || hasChoice || !!openGroups[g.key];
          return (
            <div key={g.key} className="space-y-2" data-testid={`s2-group-${g.key}`}>
              {single ? (
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{L(g)}</p>
              ) : (
                <button type="button" onClick={() => setOpenGroups((o) => ({ ...o, [g.key]: !expanded }))} aria-expanded={expanded} className="flex min-h-10 w-full items-center justify-between rounded-xl bg-muted/50 px-3 text-left text-sm font-bold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid={`s2-group-toggle-${g.key}`}>
                  {L(g)}
                  <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
                </button>
              )}
              {expanded && (
                <>
                  <div className="flex flex-wrap gap-2">{chips('offer', g.offers, 's2-offer')}</div>
                  {g.key === 'A' && food && cuisineList.length > 0 && (
                    <Group title={t('give1.s2.cuisine_q', 'Which cuisine would they enjoy?')}>
                      <CountChip label={t('give1.s2.all', 'All')} selected={selection.cuisine.length === 0} onClick={() => clearStep2('cuisine')} showCount={false} testId="s2-cuisine-all" />
                      {shownCuisines.map((o) => (
                        <CountChip key={o.key} label={L(o)} count={countOf('cuisine', o.key)} selected={sel('cuisine', o.key)} onClick={() => toggleStep2('cuisine', o.key)} testId={`s2-cuisine-${o.key}`} />
                      ))}
                      {cuisineList.length > FIRST_CUISINES && (
                        <button type="button" onClick={() => setMoreCuisines((v) => !v)} className="min-h-10 px-2 text-sm font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="s2-more-cuisines">
                          {moreCuisines ? t('give1.s2.fewer', 'Fewer') : t('give1.s2.more_cuisines', 'More cuisines')}
                        </button>
                      )}
                    </Group>
                  )}
                  {g.key === 'A' && food && (tax.diets ?? []).length > 0 && (
                    (showDiet || selection.diet.length > 0) ? (
                      <Group title={t('give1.s2.diet', 'Dietary preferences')}>{chips('diet', tax.diets, 's2-diet')}</Group>
                    ) : (
                      <button type="button" onClick={() => setShowDiet(true)} className="min-h-10 px-1 text-sm font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="s2-show-diet">
                        {t('give1.s2.diet_add', '+ Dietary preferences')}
                      </button>
                    )
                  )}
                </>
              )}
            </div>
          );
        })}
        <Group title={t('give1.s2.type_q', 'How would you like to give the gift?')}>
          {['value', 'offer'].map((type) => (
            <CountChip
              key={type}
              label={typeLabel[type]}
              count={countsError ? null : counts?.gift_type?.[type] ?? null}
              selected={effGiftType === type}
              disabled={ltc && type === 'offer'}
              onClick={() => { if (!(ltc && type === 'value')) setGiftType(type); }}
              testId={`s2-type-${type}`}
            />
          ))}
        </Group>
        {ltc && <p className="text-xs text-muted-foreground" data-testid="s2-ltc-note">{t('give1.s2.ltc_note', '"Let them choose" always gives Choice, so Surprise is not available with it.')}</p>}
      </Row>

      <Row id="place" title={t('give1.s2.place', 'Location & features')} summary={placeSummary} open={!!open.place} onToggle={() => toggleOpen('place')}>
        {/* Search location, inline (ONE MASTER §04): city fallback / near me / radius. Not a preference: never counted, never changed by a feature. */}
        <div className="space-y-2 rounded-xl bg-muted/40 p-3" data-testid="s2-location">
          <p className="flex items-center gap-1.5 text-sm font-bold text-navy"><MapPin className="size-4 text-primary" aria-hidden="true" /><span className="min-w-0 truncate" data-testid="s2-location-label">{referencePoint?.label ?? 'Haarlem'}</span></p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { if (defaultReferencePoint) applyReferencePoint(defaultReferencePoint, { nearMe: false }); }} aria-pressed={!nearMe} className={cn('min-h-9 rounded-full border px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', !nearMe ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-navy')} data-testid="s2-loc-city">
              {defaultReferencePoint?.label ?? 'Haarlem'}
            </button>
            <button type="button" onClick={() => locate()} disabled={locating} aria-pressed={!!nearMe} className={cn('inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', nearMe ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-navy')} data-testid="s2-loc-near">
              {locating ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <LocateFixed className="size-3.5" aria-hidden="true" />}
              {t('give.location.near_me', 'Near me')}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('give1.s2.radius', 'Distance')}>
            <span className="text-xs font-semibold text-muted-foreground">{t('give1.s2.radius', 'Distance')}</span>
            {RADII.map((r) => (
              <button key={r ?? 'all'} type="button" onClick={() => setRadiusKm(r)} aria-pressed={(radiusKm ?? null) === r} className={cn('min-h-8 rounded-full border px-2.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', (radiusKm ?? null) === r ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-navy')} data-testid={`s2-radius-${r ?? 'all'}`}>
                {r ? `${r} km` : t('give1.s2.radius_all', 'Any')}
              </button>
            ))}
          </div>
          {geoError && <p role="alert" className="text-xs text-destructive">{geoError}</p>}
        </div>
        <Group>
          {FIRST_FEATURES.map(([dim, key]) => {
            const list = { environment: tax.environment, accessibility: tax.accessibility, facility: tax.facilities }[dim] ?? [];
            const o = list.find((x) => x.key === key);
            return o ? <CountChip key={`${dim}-${key}`} label={L(o)} count={countOf(dim, key)} selected={sel(dim, key)} onClick={() => toggleStep2(dim, key)} testId={`s2-feat-${dim}-${key}`} /> : null;
          })}
        </Group>
        {(moreFeatures || [...(tax.environment ?? []), ...(tax.accessibility ?? []), ...(tax.facilities ?? []), ...(tax.services ?? [])].some((o) => !FIRST_FEATURES.some(([, k]) => k === o.key) && (sel('environment', o.key) || sel('accessibility', o.key) || sel('facility', o.key) || sel('service', o.key)))) && (
          <>
            <Group title={t('give1.s2.environment', 'Environment')}>{chips('environment', (tax.environment ?? []).filter((o) => !FIRST_FEATURES.some(([d, k]) => d === 'environment' && k === o.key)), 's2-env')}</Group>
            <Group title={t('give1.s2.accessibility', 'Accessibility')}>{chips('accessibility', (tax.accessibility ?? []).filter((o) => !FIRST_FEATURES.some(([d, k]) => d === 'accessibility' && k === o.key)), 's2-acc')}</Group>
            <Group title={t('give1.s2.facilities', 'Facilities')}>{chips('facility', (tax.facilities ?? []).filter((o) => !FIRST_FEATURES.some(([d, k]) => d === 'facility' && k === o.key)), 's2-fac')}</Group>
            <Group title={t('give1.s2.service', 'Service')}>{chips('service', tax.services ?? [], 's2-svc')}</Group>
          </>
        )}
        <button type="button" onClick={() => setMoreFeatures((v) => !v)} className="min-h-10 px-1 text-sm font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="s2-more-features">
          {moreFeatures ? t('give1.s2.fewer', 'Fewer') : t('give1.s2.more_features', 'More features')}
        </button>
      </Row>

      </div>
      )}

      {countsError && <p role="status" className="text-xs text-muted-foreground" data-testid="s2-counts-unavailable">{t('give1.s2.counts_unavailable', 'Numbers are temporarily unavailable.')}</p>}
      <div className="rounded-2xl bg-accent/40 px-4 py-3 text-sm" data-testid="give1-selection">
        <p className="text-sm font-extrabold text-primary">{t('give1.c02.your_choices', 'Your choices')}</p>
        <p className="mt-1 leading-snug text-navy">{summary.join(' · ')}</p>
      </div>
    </div>
  );
}
