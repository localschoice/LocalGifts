'use client';

/**
 * Give 2.0 / GMC R2 - Step 2 "Maak het persoonlijker" (/give/personalise). Six compact expandable tiles (Met wie? first, then the
 * five API refinement groups) that expand in place, an "n/6 preferences" counter, and the ONLY mandatory answer: the budget.
 * Met wie? = four independent optional parts (relationship, occasion, participant count, "I'm joining" tri-state).
 * Everything is stored as stable keys; "unknown" is a valid, never-filled-in state for all four parts.
 */
import { Fragment, useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, ChevronRight, Pencil, Sparkles } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGive3Store } from '@/stores/give3Store';
import { useEnsureDefaultGiveReferenceLocation } from '@/hooks/useGive';
import { useGiveTaxonomy3, useGive3Bootstrap, give3Label } from '@/hooks/useGive3';
import { give3GroupIcon, Give3Icon } from '@/lib/give3Icons';
import { GIVE3_BUDGET_BANDS } from '@/lib/give3Budget';
import { MULTI_GROUPS, CUISINE_PARENT_KEY, filledGroups } from '@/lib/give3Rules';
import { cn } from '@/lib/utils';
import { ITEM, POP, FADE, SPRING, SPRING_POP, TAP, HOVER_LIFT, useGive3Enter, useGive3Stagger, useGive3Collapse } from '@/lib/give3Motion';
import { Give3Header, Give3Title, Give3Wide, Give3Pill } from './Give3Parts';

/** Grid columns for the touchpoint cards (1 phone / 2 tablet / 3 desktop) so the inline editing panel lands under the right row. */
function subscribeCols(cb) {
  const mqs = [window.matchMedia('(min-width: 640px)'), window.matchMedia('(min-width: 1024px)')];
  mqs.forEach((m) => m.addEventListener('change', cb));
  return () => mqs.forEach((m) => m.removeEventListener('change', cb));
}
const colsSnapshot = () => (window.matchMedia('(min-width: 1024px)').matches ? 3 : window.matchMedia('(min-width: 640px)').matches ? 2 : 1);
const useCols = () => useSyncExternalStore(subscribeCols, colsSnapshot, () => 3);

const byKey = (list, key) => (list ?? []).find((x) => x.key === key);

/** The refinement-tile summary (selected labels joined with " · "), or null when nothing explicit is chosen. */
export function useGive3Summaries(taxonomy, locale, t) {
  const s = useGive3Store();
  const L = (item) => give3Label(item, locale);
  const out = {};
  const who = [];
  if (s.relationshipKey) who.push(L(byKey(taxonomy?.relationships, s.relationshipKey)));
  if (s.occasionKey) who.push(L(byKey(taxonomy?.occasions, s.occasionKey)));
  if (s.participantCount) who.push(L(byKey(taxonomy?.participant_options, s.participantCount)));
  if (s.buyerJoining === true) who.push(t('give3.who.joining_short', 'I am joining'));
  out.who = who.filter(Boolean);
  for (const grp of taxonomy?.refinement_groups ?? []) {
    const field = MULTI_GROUPS[grp.key];
    if (!field) continue;
    const labels = s[field].map((k) => L(byKey(grp.values, k))).filter(Boolean);
    if (grp.key === 'interest') {
      const parent = byKey(grp.values, CUISINE_PARENT_KEY);
      for (const c of s.cuisineKeys) labels.push(L(byKey(parent?.cuisines, c)));
    }
    out[grp.key] = labels.filter(Boolean);
  }
  return out;
}

function Section({ title, children, id }) {
  return (
    <div className="space-y-2" role="group" aria-labelledby={id}>
      <h3 id={id} className="text-[15px] font-bold text-navy">{title}</h3>
      {children}
    </div>
  );
}

function WhoPanel({ taxonomy, locale, t }) {
  const relationshipKey = useGive3Store((s) => s.relationshipKey);
  const occasionKey = useGive3Store((s) => s.occasionKey);
  const participantCount = useGive3Store((s) => s.participantCount);
  const buyerJoining = useGive3Store((s) => s.buyerJoining);
  const setRelationship = useGive3Store((s) => s.setRelationship);
  const setOccasion = useGive3Store((s) => s.setOccasion);
  const setParticipantCount = useGive3Store((s) => s.setParticipantCount);
  const setBuyerJoining = useGive3Store((s) => s.setBuyerJoining);
  return (
    <div className="space-y-5">
      <Section id="give3-who-rel" title={t('give3.who.relationship', 'Who is the gift for?')}>
        <div className="flex flex-wrap gap-2">
          {(taxonomy?.relationships ?? []).map((r) => (
            <Give3Pill key={r.key} selected={relationshipKey === r.key} onClick={() => setRelationship(r.key)} testId={`give3-rel-${r.key}`}>{give3Label(r, locale)}</Give3Pill>
          ))}
        </div>
      </Section>
      <Section id="give3-who-occ" title={t('give3.who.occasion', 'What is the occasion?')}>
        <div className="flex flex-wrap gap-2">
          {(taxonomy?.occasions ?? []).map((o) => (
            <Give3Pill key={o.key} selected={occasionKey === o.key} onClick={() => setOccasion(o.key)} testId={`give3-occ-${o.key}`}>{give3Label(o, locale)}</Give3Pill>
          ))}
        </div>
      </Section>
      <Section id="give3-who-count" title={t('give3.who.count', 'For how many people?')}>
        <div className="flex flex-wrap gap-2">
          {(taxonomy?.participant_options ?? []).map((p) => (
            <Give3Pill key={p.key} selected={participantCount === p.key} onClick={() => setParticipantCount(p.key)} testId={`give3-count-${p.key}`}>{give3Label(p, locale)}</Give3Pill>
          ))}
        </div>
      </Section>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border bg-background px-4 py-2 text-[15px] font-medium text-navy has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary">
        <input type="checkbox" checked={buyerJoining === true} onChange={(e) => setBuyerJoining(e.target.checked)} data-testid="give3-joining" className="size-5 accent-[var(--primary)]" />
        {t('give3.who.joining', 'I am going along myself')}
      </label>
    </div>
  );
}

function GroupPanel({ group, locale, t }) {
  const field = MULTI_GROUPS[group.key];
  const selected = useGive3Store((s) => s[field]);
  const cuisineKeys = useGive3Store((s) => s.cuisineKeys);
  const toggleRefinement = useGive3Store((s) => s.toggleRefinement);
  const toggleCuisine = useGive3Store((s) => s.toggleCuisine);
  const parent = group.key === 'interest' && selected.includes(CUISINE_PARENT_KEY) ? byKey(group.values, CUISINE_PARENT_KEY) : null;
  const collapse = useGive3Collapse(0);
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {group.values.map((v) => (
          <Give3Pill key={v.key} selected={selected.includes(v.key)} onClick={() => toggleRefinement(group.key, v.key)} testId={`give3-${group.key}-${v.key}`}>{give3Label(v, locale)}</Give3Pill>
        ))}
      </div>
      <AnimatePresence initial={false}>
        {parent?.cuisines?.length > 0 && (
          <motion.div key="cuisines" {...collapse}>
            <div className="pt-5">
              <Section id="give3-cuisines-h" title={t('give3.cuisines', 'Which cuisines?')}>
                <div className="flex flex-wrap gap-2" data-testid="give3-cuisines">
                  {parent.cuisines.map((c) => (
                    <Give3Pill key={c.key} selected={cuisineKeys.includes(c.key)} onClick={() => toggleCuisine(c.key)} testId={`give3-cuisine-${c.key}`}>{give3Label(c, locale)}</Give3Pill>
                  ))}
                </div>
              </Section>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Give3PersonaliseScreen() {
  const { t, locale } = useLocalization();
  const router = useRouter();
  const budget = useGive3Store((s) => s.budget);
  const setBudgetBand = useGive3Store((s) => s.setBudgetBand);
  const filled = useGive3Store((s) => filledGroups(s).length);
  const [openKey, setOpenKey] = useState(null);
  const enter = useGive3Enter();
  const reduce = useReducedMotion();
  const panelCollapse = useGive3Collapse(12); // 12px = the tile grid's row gap

  // Deep link from the results empty state ("Pas je budget aan"): /give/personalise#budget scrolls to the budget question.
  useEffect(() => {
    if (window.location.hash !== '#budget') return undefined;
    const id = setTimeout(() => document.getElementById('give3-budget')?.scrollIntoView({ block: 'center' }), 400);
    return () => clearTimeout(id);
  }, []);

  useEnsureDefaultGiveReferenceLocation();
  const { data: taxonomy, isLoading, isError, refetch } = useGiveTaxonomy3();
  useGive3Bootstrap(taxonomy);
  const summaries = useGive3Summaries(taxonomy, locale, t);

  const tiles = taxonomy
    ? [
        { key: 'who', label: t('give3.group.who', 'With whom?'), hint: t('give3.hint.who', 'Who, occasion, group size') },
        ...(taxonomy.refinement_groups ?? []).filter((g) => MULTI_GROUPS[g.key]).map((g) => ({ key: g.key, label: give3Label(g, locale), group: g, hint: t('give3.hint.optional', 'Optional') })),
      ]
    : [];
  const totalGroups = 6;
  const COLS = useCols();
  const openIndex = tiles.findIndex((x) => x.key === openKey);
  const tilesStagger = useGive3Stagger(tiles.length, { delay: 0.12 });

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-full bg-gradient-to-b from-accent/40 via-background to-background">
      <Give3Header current="refine" backHref="/give/wish" />
      <Give3Wide className="lg:pb-10">
        <div className="flex flex-col gap-6 lg:gap-5">
          <Give3Title center title={t('give3.v2.personalise_title', 'Make it unforgettable & personal')} subtitle={t('give3.v2.personalise_subtitle', 'Choose what matters most to your recipient. Everything is optional except your budget.')} />

          {isLoading && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-3" data-testid="give3-loading" aria-busy="true">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-[148px] w-full rounded-2xl" />
              ))}
            </div>
          )}
          {isError && (
            <div role="alert" className="space-y-3 rounded-2xl bg-destructive/5 p-4 ring-1 ring-destructive/20" data-testid="give3-error">
              <p className="text-sm font-semibold text-destructive">{t('give3.error.title', 'We could not load the options.')}</p>
              <button type="button" onClick={() => refetch()} className="min-h-11 rounded-full border border-border bg-background px-4 text-sm font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                {t('give3.error.retry', 'Try again')}
              </button>
            </div>
          )}

          {tiles.length > 0 && (
            <motion.div {...enter(0.08)} className="flex flex-col gap-4 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-black/5 sm:flex-row sm:items-center sm:justify-between sm:p-5" data-testid="give3-count">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
                  <Sparkles className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-lg font-bold leading-tight text-navy">{t('give3.counter', '{n}/{total} preferences filled in').replace('{n}', filled).replace('{total}', totalGroups)}</p>
                  <p className="text-xs text-muted-foreground sm:text-sm">{t('give3.v2.counter_hint', 'The more you refine, the more personal your results will be.')}</p>
                </div>
              </div>
              <div className="w-full sm:w-72">
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{t('give3.v2.prefs_filled', 'Preferences filled')}</span>
                  <motion.span key={filled} initial={reduce ? false : { scale: 1.35 }} animate={{ scale: 1 }} transition={SPRING_POP} className="inline-block font-bold text-primary">{filled}/{totalGroups}</motion.span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={totalGroups} aria-valuenow={filled} aria-label={t('give3.v2.prefs_filled', 'Preferences filled')}>
                  <motion.div
                    className="h-full rounded-full bg-primary"
                    initial={reduce ? false : { width: '0%' }}
                    animate={{ width: `${(filled / totalGroups) * 100}%` }}
                    transition={reduce ? { duration: 0 } : { ...SPRING, delay: 0.2 }}
                  />
                </div>
              </div>
            </motion.div>
          )}

          {tiles.length > 0 && (
            <motion.section {...enter(0.12)} aria-labelledby="give3-touch-h" className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="give3-touch-h" className="text-xl font-extrabold text-navy lg:text-xl">{t('give3.v2.touchpoints', 'Recipient touchpoints')}</h2>
                <p className="text-sm text-muted-foreground">{t('give3.v2.touch_hint', 'Tap any card to modify or add details')}</p>
              </div>
              <motion.div {...tilesStagger} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-3" data-testid="give3-tiles">
                {tiles.map((tile, i) => {
                  const vals = summaries[tile.key] ?? [];
                  const isFilled = vals.length > 0;
                  const open = openKey === tile.key;
                  const endOfRow = i % COLS === COLS - 1 || i === tiles.length - 1;
                  const panelHere = openIndex >= 0 && Math.floor(openIndex / COLS) === Math.floor(i / COLS) && endOfRow;
                  return (
                    <Fragment key={tile.key}>
                      <motion.button
                        type="button"
                        variants={ITEM}
                        whileTap={{ scale: 0.98 }}
                        whileHover={HOVER_LIFT}
                        onClick={() => setOpenKey(open ? null : tile.key)}
                        aria-expanded={open}
                        aria-controls={`give3-panel-${tile.key}`}
                        data-testid={`give3-tile-${tile.key}`}
                        className={cn(
                          'relative flex min-h-[148px] flex-col items-stretch gap-1 rounded-2xl border-[1.5px] p-3.5 text-left shadow-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:p-3.5',
                          isFilled ? 'border-primary bg-accent' : 'border-transparent bg-card ring-1 ring-black/5 hover:bg-muted/40',
                          open && 'ring-2 ring-primary/40'
                        )}
                      >
                        <AnimatePresence initial={false}>
                          {isFilled && (
                            <motion.span key="badge" {...POP} className="absolute -right-2 -top-2 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm" aria-hidden="true">
                              <Check className="size-3.5 stroke-3" />
                            </motion.span>
                          )}
                        </AnimatePresence>
                        <span className="flex items-start justify-between">
                          <span className={cn('flex size-10 items-center justify-center rounded-xl', isFilled ? 'bg-white text-primary shadow-sm' : 'bg-muted text-navy/70')}>
                            <Give3Icon icon={give3GroupIcon(tile.key)} className="size-5" aria-hidden="true" />
                          </span>
                          <span className="flex size-7 items-center justify-center rounded-full bg-background text-navy/70 shadow-sm ring-1 ring-black/5" aria-hidden="true">
                            <Pencil className="size-3.5" />
                          </span>
                        </span>
                        <span className={cn('mt-1 text-[13px] font-semibold leading-tight', isFilled ? 'text-primary' : 'text-muted-foreground')}>{tile.label}</span>
                        <span data-testid={`give3-summary-${tile.key}`} className={cn('text-sm leading-snug', isFilled ? 'font-bold text-navy' : 'text-muted-foreground')}>
                          {isFilled ? vals.join(' · ') : t('give3.v2.not_set', 'Not set')}
                        </span>
                        <span className="mt-auto flex items-center justify-between border-t border-border/60 pt-2 text-[13px]">
                          <span className="text-muted-foreground">{isFilled ? '' : tile.hint}</span>
                          <span className={cn('inline-flex items-center gap-0.5 font-semibold', isFilled ? 'text-primary' : 'text-navy/70')}>
                            {isFilled ? t('give3.v2.edit', 'Edit') : t('give3.v2.set', 'Set')}
                            <ChevronRight className="size-4" aria-hidden="true" />
                          </span>
                        </span>
                      </motion.button>
                      <AnimatePresence initial={false}>
                      {panelHere && (
                        <motion.div
                          key="panel"
                          {...panelCollapse}
                          id={`give3-panel-${tiles[openIndex].key}`}
                          role="region"
                          aria-label={tiles[openIndex].label}
                          data-testid="give3-panel"
                          className="col-span-full"
                        >
                         <div className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-xs lg:p-4">
                          <div className="flex items-center justify-between gap-3">
                            <h2 className="text-lg font-bold text-navy">{tiles[openIndex].label}</h2>
                            <div className="flex items-center gap-1">
                              {(summaries[tiles[openIndex].key] ?? []).length > 0 && (
                                <motion.button type="button" whileTap={TAP} onClick={() => useGive3Store.getState().clearGroup(tiles[openIndex].key)} data-testid="give3-clear-group" className="min-h-11 px-2 text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                                  {t('give3.clear', 'Clear')}
                                </motion.button>
                              )}
                              <motion.button type="button" whileTap={TAP} onClick={() => setOpenKey(null)} data-testid="give3-panel-done" className="min-h-11 px-2 text-sm font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                                {t('give3.done', 'Done')}
                              </motion.button>
                            </div>
                          </div>
                          {tiles[openIndex].key === 'who' ? <WhoPanel taxonomy={taxonomy} locale={locale} t={t} /> : <GroupPanel group={tiles[openIndex].group} locale={locale} t={t} />}
                         </div>
                        </motion.div>
                      )}
                      </AnimatePresence>
                    </Fragment>
                  );
                })}
              </motion.div>
            </motion.section>
          )}

          <motion.section {...enter(0.2)} id="give3-budget" aria-labelledby="give3-budget-h" className="space-y-4 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-black/5" data-testid="give3-budget">
            <div className="space-y-1">
              <h2 id="give3-budget-h" className="flex flex-wrap items-center gap-2.5 text-xl font-extrabold text-navy">
                {t('give3.budget.title', 'What is your budget?')}
                <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-primary">{t('give3.v2.required', 'Required')}</span>
              </h2>
              <p className="text-sm text-muted-foreground">{t('give3.v2.budget_hint', 'Prices are shown per gift. Fees are added at checkout.')}</p>
            </div>
            <div className="flex flex-wrap gap-2.5 lg:flex-nowrap">
              {GIVE3_BUDGET_BANDS.map((b) => (
                <Give3Pill key={b.key} selected={budget?.bandKey === b.key} onClick={() => setBudgetBand(b.key)} testId={`give3-budget-${b.key}`} className="min-h-11 lg:flex-1">
                  {locale === 'nl' ? b.nl : b.en}
                </Give3Pill>
              ))}
            </div>
          </motion.section>

          <motion.div {...enter(0.28)} className="flex flex-col gap-3 border-t border-border/60 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <motion.button type="button" whileTap={TAP} onClick={() => router.push('/give/wish')} data-testid="give3-back-wishes" className="flex min-h-11 items-center gap-2 self-start px-1 text-[15px] font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <ArrowLeft className="size-4" aria-hidden="true" />
              {t('give3.v2.back_wishes', 'Back to Wishes')}
            </motion.button>
            <div className="flex flex-col items-stretch gap-1.5 sm:items-end">
              <AnimatePresence initial={false}>
                {!budget && (
                  <motion.p key="hint" {...FADE} className="text-center text-sm text-muted-foreground sm:text-right" data-testid="give3-show-results-hint">
                    {t('give3.budget.hint', 'Choose a budget to continue')}
                  </motion.p>
                )}
              </AnimatePresence>
              <motion.button
                type="button"
                onClick={budget ? () => router.push('/give/review') : undefined}
                disabled={!budget}
                aria-disabled={!budget || undefined}
                data-testid="give3-show-results"
                initial={false}
                animate={budget ? { opacity: 1, scale: [1, 1.06, 1] } : { opacity: 0.45, scale: 0.98 }}
                transition={budget ? { opacity: { duration: 0.2 }, scale: { duration: 0.4, ease: 'easeOut' } } : { duration: 0.2 }}
                whileTap={budget ? TAP : undefined}
                whileHover={budget ? { scale: 1.02 } : undefined}
                className="flex h-12 min-w-60 items-center justify-center gap-2 rounded-full bg-primary px-7 text-base font-bold text-primary-foreground shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed"
              >
                {t('give3.show_results', 'Show results')}
                <ArrowRight className="size-5" aria-hidden="true" />
              </motion.button>
            </div>
          </motion.div>
        </div>
      </Give3Wide>
    </div>
    </MotionConfig>
  );
}
