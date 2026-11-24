'use client';

/**
 * Give 2.0 / GMC R2 - Step 1 "Doel & Wens" (/give/wish). One continuous, fully skippable screen:
 * goal tiles -> subgoal pills -> Wish tiles (max 5, primary + "see more" additional share ONE limit).
 * Nothing is preselected; changing the goal clears only the subgoal; Wishes live in the store and stay visible as removable chips.
 * Direct entries (?goal / ?subgoal / ?wish / ?occasion) are applied once by useGive3Bootstrap; invalid keys are ignored.
 */
import { useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Check, ChevronDown, Sparkles, X } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGive3Store } from '@/stores/give3Store';
import { useEnsureDefaultGiveReferenceLocation } from '@/hooks/useGive';
import { useGiveTaxonomy3, useGive3Bootstrap, give3Label } from '@/hooks/useGive3';
import { Give3WishLocationCard } from './Give3WishLocationCard';
import { give3GoalIcon, give3WishIcon, Give3Icon } from '@/lib/give3Icons';
import { MAX_EXPLICIT_WISHES } from '@/lib/give3Rules';
import { cn } from '@/lib/utils';
import { ITEM, ITEM_SMALL, POP, SPRING, SPRING_POP, TAP, HOVER_LIFT, useGive3Enter, useGive3Stagger, useGive3Collapse, useGive3Appear } from '@/lib/give3Motion';
import { Give3Header, Give3Title, Give3Wide, Give3Pill } from './Give3Parts';

/** Large selectable tile: icon in a soft circle above the label. `imageUrl` is the optional photo path (the API has none yet -> icon). */
function Give3Tile({ selected, onClick, icon, label, imageUrl, testId, compact = false }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      data-testid={testId}
      variants={ITEM}
      whileTap={TAP}
      whileHover={HOVER_LIFT}
      className={cn(
        'relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border-[1.5px] text-center shadow-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        selected ? 'border-primary bg-accent' : 'border-transparent bg-card ring-1 ring-black/5 hover:bg-muted/40',
        compact ? 'min-h-[104px] gap-2 px-1.5 py-3 lg:min-h-[96px] lg:gap-1.5' : 'min-h-[104px] gap-2 px-1.5 py-3 lg:min-h-[88px] lg:gap-1.5'
      )}
    >
      <AnimatePresence initial={false}>
        {selected && (
          <motion.span key="badge" {...POP} className="absolute right-2 top-2 z-10 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground lg:size-6">
            <Check className="size-3 stroke-3 lg:size-3.5" aria-hidden="true" />
          </motion.span>
        )}
      </AnimatePresence>
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" className="h-14 w-full object-cover" />
      ) : (
        <motion.span initial={false} animate={{ scale: selected ? 1.08 : 1 }} transition={SPRING_POP} className={cn('flex size-11 items-center justify-center rounded-full transition-colors duration-200 lg:size-10', selected ? 'bg-primary/10 text-primary' : 'bg-muted text-navy/70')}>
          <Give3Icon icon={icon} className="size-5 lg:size-5" strokeWidth={1.6} aria-hidden="true" />
        </motion.span>
      )}
      <span className={cn('px-1 text-[13px] leading-tight [overflow-wrap:anywhere] lg:text-[15px]', selected ? 'font-bold text-primary' : 'font-medium text-navy')}>{label}</span>
    </motion.button>
  );
}

/** Subgoal pills: stagger in each time the goal changes (the parent swaps them through AnimatePresence, keyed by goal). */
function SubgoalPills({ goal, subgoalKey, selectSubgoal, locale }) {
  const stagger = useGive3Stagger(goal.subgoals.length, { delay: 0.02 });
  return (
    <motion.div {...stagger} className="flex flex-wrap gap-2.5">
      {goal.subgoals.map((s) => (
        <Give3Pill key={s.key} variants={ITEM_SMALL} selected={subgoalKey === s.key} onClick={() => selectSubgoal(s.key, goal.key)} testId={`give3-subgoal-${s.key}`}>
          {give3Label(s, locale)}
        </Give3Pill>
      ))}
    </motion.div>
  );
}

/** Tiles stagger in whenever the grid mounts (it is keyed by subgoal, so it replays when the subgoal changes). */
function WishGrid({ wishes, selectedCodes, onToggle, locale, testPrefix }) {
  const stagger = useGive3Stagger(wishes.length);
  return (
    <motion.div {...stagger} className="grid grid-cols-3 gap-2.5 lg:grid-cols-4 lg:gap-3">
      {wishes.map((w) => (
        <Give3Tile
          key={w.code}
          selected={selectedCodes.includes(w.code)}
          onClick={() => onToggle(w.code)}
          icon={give3WishIcon(w)}
          imageUrl={w.image_url ?? null}
          label={give3Label(w, locale)}
          testId={`${testPrefix}-${w.code}`}
        />
      ))}
    </motion.div>
  );
}

export function Give3WishScreen() {
  const { t, locale } = useLocalization();
  const router = useRouter();
  const sp = useSearchParams();
  const goalKey = useGive3Store((s) => s.goalKey);
  const subgoalKey = useGive3Store((s) => s.subgoalKey);
  const explicitWishCodes = useGive3Store((s) => s.explicitWishCodes);
  const selectGoal = useGive3Store((s) => s.selectGoal);
  const selectSubgoal = useGive3Store((s) => s.selectSubgoal);
  const toggleWish = useGive3Store((s) => s.toggleWish);
  const [limitHit, setLimitHit] = useState(false);
  const [limitTick, setLimitTick] = useState(0); // bumps on every refused 6th Wish so the message shakes again
  const [moreFor, setMoreFor] = useState(null); // subgoal key whose "more wishes" are expanded
  const enter = useGive3Enter();
  const appear = useGive3Appear();
  const collapse = useGive3Collapse(0);

  useEnsureDefaultGiveReferenceLocation();
  const { data: taxonomy, isLoading, isError, refetch } = useGiveTaxonomy3();

  const entryParams = useMemo(() => ({ goal: sp.get('goal'), subgoal: sp.get('subgoal'), wish: sp.get('wish'), occasion: sp.get('occasion'), business: sp.get('business') }), [sp]);
  useGive3Bootstrap(taxonomy, entryParams);

  const goals = taxonomy?.goals ?? [];
  const goal = goals.find((g) => g.key === goalKey) ?? null;
  const subgoal = goal?.subgoals?.find((s) => s.key === subgoalKey) ?? null;
  const wishByCode = useMemo(() => new Map((taxonomy?.wishes ?? []).map((w) => [w.code, w])), [taxonomy]);
  const maxWishes = taxonomy?.limits?.max_explicit_wishes ?? MAX_EXPLICIT_WISHES;

  const goalLabel = give3Label(goal, locale);
  const chosenCount = explicitWishCodes.length;
  const nothingChosen = !goalKey && !subgoalKey && chosenCount === 0;
  const moreOpen = moreFor === subgoalKey && !!subgoalKey;

  function onToggleWish(code) {
    const res = toggleWish(code);
    setLimitHit(res === 'max');
    if (res === 'max') setLimitTick((n) => n + 1);
  }

  function removeWish(code) {
    toggleWish(code);
    setLimitHit(false);
  }

  function resetWishes() {
    for (const code of useGive3Store.getState().explicitWishCodes) toggleWish(code);
    setLimitHit(false);
  }

  const goalsStagger = useGive3Stagger(goals.length, { delay: 0.1 });
  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-full bg-gradient-to-b from-accent/40 via-background to-background">
      <Give3Header current="wish" backHref="/give" />
      <Give3Wide>
        <div className="flex flex-col gap-6 lg:gap-5">
          <Give3WishLocationCard />
          <Give3Title center title={t('give3.wish.title', 'What do you want to give someone?')} subtitle={t('give3.v2.wish_subtitle', 'Choose what this moment should mean, or skip ahead if you are just browsing.')} />

          {isLoading && (
            <div className="grid grid-cols-3 gap-2.5 lg:gap-3" data-testid="give3-loading" aria-busy="true">
              {Array.from({ length: 9 }).map((_, i) => (
                <Skeleton key={i} className="h-[104px] w-full rounded-2xl lg:h-[96px]" />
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

          {!isLoading && !isError && goals.length === 0 && (
            <p className="rounded-2xl bg-muted/50 p-4 text-sm text-muted-foreground" data-testid="give3-empty">{t('give3.empty', 'No options available right now.')}</p>
          )}

          {goals.length > 0 && (
            <section aria-label={t('give3.wish.goals_aria', 'Goals')}>
              <motion.div {...goalsStagger} className="grid grid-cols-3 gap-2.5 lg:gap-3">
                {goals.map((g) => (
                  <Give3Tile key={g.key} compact selected={goalKey === g.key} onClick={() => selectGoal(g.key)} icon={give3GoalIcon(g)} imageUrl={g.image_url ?? null} label={give3Label(g, locale)} testId={`give3-goal-${g.key}`} />
                ))}
              </motion.div>
            </section>
          )}

          <AnimatePresence initial={false}>
            {goal && (goal.subgoals?.length ?? 0) > 0 && (
              <motion.section key="subgoal-card" {...appear} aria-labelledby="give3-sub-h" className="rounded-2xl border-l-4 border-primary bg-card p-5 shadow-sm ring-1 ring-black/5 lg:p-4" data-testid="give3-subgoals">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div key={goal.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.25 }} className="space-y-3">
                    <div className="space-y-1">
                      <h2 id="give3-sub-h" className="flex items-center gap-2 text-lg font-bold text-navy">
                        <Sparkles className="size-5 shrink-0 text-primary" aria-hidden="true" />
                        {t('give3.wish.sub_question', 'What fits {goal} best?').replace('{goal}', goalLabel)}
                      </h2>
                      <p className="text-sm text-muted-foreground">{t('give3.v2.sub_hint', 'Fine-tune recommendations to match the exact nuance of this gift.')}</p>
                    </div>
                    <SubgoalPills goal={goal} subgoalKey={subgoalKey} selectSubgoal={selectSubgoal} locale={locale} />
                  </motion.div>
                </AnimatePresence>
              </motion.section>
            )}
          </AnimatePresence>

          {subgoal && (
            <motion.section key={subgoal.key} {...enter(0.04)} aria-labelledby="give3-wish-h" className="space-y-4" data-testid="give3-wishes">
              <h2 id="give3-wish-h" className="text-lg font-bold text-navy lg:text-lg">
                {t('give3.wish.pick', 'Choose one or more wishes')} <span className="text-sm font-normal text-muted-foreground">{t('give3.wish.max', '(max. {n})').replace('{n}', maxWishes)}</span>
              </h2>
              <WishGrid key={`p-${subgoal.key}`} wishes={subgoal.wishes?.primary ?? []} selectedCodes={explicitWishCodes} onToggle={onToggleWish} locale={locale} testPrefix="give3-wish" />
              {(subgoal.wishes?.additional?.length ?? 0) > 0 && (
                <div>
                  <motion.button
                    type="button"
                    whileTap={TAP}
                    onClick={() => setMoreFor(moreOpen ? null : subgoalKey)}
                    aria-expanded={moreOpen}
                    data-testid="give3-more-toggle"
                    className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl text-[15px] font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {t('give3.wish.more', 'See more matching wishes')}
                    <ChevronDown className={cn('size-4 transition-transform', moreOpen && 'rotate-180')} aria-hidden="true" />
                  </motion.button>
                  <AnimatePresence initial={false}>
                    {moreOpen && (
                      <motion.div key="more" {...collapse}>
                        <div className="pt-4">
                          <WishGrid wishes={subgoal.wishes.additional} selectedCodes={explicitWishCodes} onToggle={onToggleWish} locale={locale} testPrefix="give3-wish" />
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </motion.section>
          )}

          {limitHit && (
            <motion.p
              key={limitTick}
              role="status"
              data-testid="give3-limit-msg"
              initial={{ opacity: 0, x: 0 }}
              animate={{ opacity: 1, x: [0, -8, 8, -5, 5, 0] }}
              transition={{ opacity: { duration: 0.2 }, x: { duration: 0.45, ease: 'easeOut' } }}
              className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-amber-200"
            >
              {t('give3.wish.limit', 'You can choose up to {n} wishes. Remove one to add another.').replace('{n}', maxWishes)}
            </motion.p>
          )}

          <AnimatePresence initial={false}>
            {chosenCount > 0 && (
              <motion.section key="chosen" {...appear} aria-labelledby="give3-chosen-h" className="space-y-3" data-testid="give3-chosen">
                <div className="flex items-center justify-between gap-3">
                  <h2 id="give3-chosen-h" className="text-sm font-bold uppercase tracking-wide text-navy">
                    {t('give3.v2.selected_themes', 'Selected wish themes')} ({chosenCount}/{maxWishes})
                  </h2>
                  <motion.button
                    type="button"
                    whileTap={TAP}
                    onClick={resetWishes}
                    data-testid="give3-reset-wishes"
                    className="min-h-11 px-1 text-sm font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {t('give3.v2.reset_all', 'Reset all')}
                  </motion.button>
                </div>
                <ul className="flex flex-wrap gap-2.5">
                  <AnimatePresence mode="popLayout" initial={false}>
                    {explicitWishCodes.map((code) => {
                      const wish = wishByCode.get(code);
                      const name = give3Label(wish, locale) || code;
                      return (
                        <motion.li key={code} layout="position" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.15 } }} transition={{ ...SPRING_POP, layout: SPRING }}>
                          <motion.button
                            type="button"
                            whileTap={TAP}
                            onClick={() => removeWish(code)}
                            data-testid={`give3-chip-${code}`}
                            aria-label={t('give3.wish.remove', 'Remove {name}').replace('{name}', name)}
                            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-primary bg-card py-1.5 pl-3.5 pr-3 text-sm font-semibold text-primary shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            <Give3Icon icon={give3WishIcon(wish)} className="size-4" aria-hidden="true" />
                            {name}
                            <X className="size-4" aria-hidden="true" />
                          </motion.button>
                        </motion.li>
                      );
                    })}
                  </AnimatePresence>
                </ul>
              </motion.section>
            )}
          </AnimatePresence>
        </div>
      </Give3Wide>

      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        transition={{ ...SPRING, delay: 0.15 }}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/95 shadow-[0_-6px_20px_rgba(0,0,0,0.05)] backdrop-blur"
      >
        <div className="mx-auto flex w-full max-w-[1100px] items-center gap-3 px-4 py-2 pb-[max(8px,env(safe-area-inset-bottom))] sm:px-6 lg:px-10">
          <div className="hidden min-w-0 sm:block">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{t('give3.v2.next_up', 'Next up')}</p>
            <p className="truncate text-sm font-semibold text-navy">{t('give3.v2.next_up_text', 'Recipient interests & budget')}</p>
          </div>
          <AnimatePresence initial={false}>
            {chosenCount > 0 && (
              <motion.span key="count" {...POP} data-testid="give3-wish-count" className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-accent px-3 text-sm font-semibold text-primary">
                <Check className="size-4" aria-hidden="true" />
                <motion.span key={chosenCount} initial={{ scale: 1.25 }} animate={{ scale: 1 }} transition={SPRING_POP} className="inline-block">
                  {(chosenCount === 1 ? t('give3.v2.wish_chosen_one', '{n} Wish chosen') : t('give3.v2.wish_chosen_many', '{n} Wishes chosen')).replace('{n}', chosenCount)}
                </motion.span>
              </motion.span>
            )}
          </AnimatePresence>
          <motion.button
            type="button"
            whileTap={TAP}
            whileHover={{ scale: 1.02 }}
            onClick={() => router.push('/give/personalise')}
            data-testid="give3-wish-next"
            className="ml-auto flex h-12 min-w-36 items-center justify-center gap-2 rounded-full bg-primary px-6 text-base font-bold text-primary-foreground shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 lg:h-11 lg:min-w-56"
          >
            {nothingChosen ? t('give3.skip', 'Skip') : t('give3.next', 'Continue')}
            <ArrowRight className="size-5" aria-hidden="true" />
          </motion.button>
        </div>
      </motion.div>
    </div>
    </MotionConfig>
  );
}
