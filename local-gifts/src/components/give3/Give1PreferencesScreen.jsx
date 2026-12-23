'use client';

/**
 * LocalGifts 1.0 Give - Screen 2 "What is your budget?" + "What would they enjoy?" (/give/personalise). Budget is the only mandatory answer
 * (five exact-cent bands). Preference chips are optional: Everything is selected by default, a specific chip deselects it, the last specific
 * chip removed brings it back, and several chips combine with OR. No further interests / mood / Value-Offer screens.
 */
import { useMemo } from 'react';
import { useWorldRouter } from '@/hooks/useWorldRouter';
import { Wallet, Sparkles } from 'lucide-react';
import { motion, MotionConfig } from 'motion/react';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGive3Store } from '@/stores/give3Store';
import { useEnsureDefaultGiveReferenceLocation } from '@/hooks/useGive';
import { useGiveTaxonomy3, useGive3Bootstrap, give3Label, useGive3Counts } from '@/hooks/useGive3';
import { useGiveStore } from '@/stores/giveStore';
import { GIVE3_BUDGET_BANDS } from '@/lib/give3Budget';
import { give3PreferenceIcon, give3PreferenceTone, Give3Icon } from '@/lib/give3Icons';
import { isEverythingSelected } from '@/lib/give3Rules';
import { cn } from '@/lib/utils';
import { useGive3Enter } from '@/lib/give3Motion';
import { Give3Header, Give3Wide, Give3Pill, Give3Cta, Give3PhotoTile } from './Give3Parts';
import { Give1SpecificPreferences } from './Give1SpecificPreferences';
import { track } from '@/lib/tracking';
import { useWorld } from '@/hooks/useWorld';

/** One preference as a photo tile (same look as the occasion tiles on Step 1). */
export function PreferenceTile({ pref, selected, onClick, label }) {
  const tone = give3PreferenceTone(pref);
  return (
    <Give3PhotoTile
      src={`/give-tiles/p-${pref.key}.jpg`}
      icon={<Give3Icon icon={give3PreferenceIcon(pref)} className={cn('size-[52%]', tone.text)} strokeWidth={2} aria-hidden="true" />}
      label={label}
      selected={selected}
      onClick={onClick}
      compact
      testId={`give1-pref-${pref.key}`}
    />
  );
}

export function Give1PreferencesScreen() {
  const { t, locale } = useLocalization();
  const router = useWorldRouter();
  // LocalGifts for Kids: the budget is chosen together with the adult ("Choose a budget together"); the adult-oriented specific
  // preferences (dinner, diet, accessibility, ...) are not offered in Kids.
  const { kids } = useWorld();
  const enter = useGive3Enter();
  const momentKey = useGive3Store((s) => s.momentKey);
  const budget = useGive3Store((s) => s.budget);
  const preferenceKeys = useGive3Store((s) => s.preferenceKeys);
  const setBudgetBand = useGive3Store((s) => s.setBudgetBand);
  const togglePreference = useGive3Store((s) => s.togglePreference);
  const everything = isEverythingSelected({ preferenceKeys });

  useEnsureDefaultGiveReferenceLocation();
  const { data: taxonomy, isLoading, isError, refetch } = useGiveTaxonomy3();
  useGive3Bootstrap(taxonomy);
  const preferences = taxonomy?.preferences ?? [];

  // ONE MASTER 13 Nov §05: Budget defaults to Alles and a skipped Step 1 is allowed, so the only stop is a CONFIRMED zero: the current
  // selection has no eligible Gift. Loading / unknown never counts as zero.
  const answers = useGive3Store();
  const referencePoint = useGiveStore((s) => s.referencePoint);
  const radiusKm = useGiveStore((s) => s.radiusKm);
  const giveLoc = useMemo(() => ({ referencePoint, radiusKm }), [referencePoint, radiusKm]);
  const { data: countsData } = useGive3Counts(answers, giveLoc, { enabled: !!taxonomy?.step2 });
  const confirmedZero = countsData?.current_total === 0;
  const canContinue = !!budget && !confirmedZero;
  void momentKey;

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-full min-h-[560px] flex-col lg:h-auto bg-gradient-to-b from-accent/40 via-background to-background">
        <Give3Header current="refine" backHref="/give/wish" />
        <Give3Wide className="flex min-h-0 flex-1 flex-col lg:flex-none pb-3 pt-1 sm:pt-3 lg:pb-10">
          <div className="flex min-h-0 flex-1 flex-col lg:flex-none gap-2.5 lg:gap-5 [&>div:last-child]:mt-auto">
            <motion.div {...enter(0.02)} className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-[24px] font-extrabold leading-tight tracking-tight text-navy lg:text-4xl">{kids ? t('kidsp.give.refine_title', 'Choose together') : t('give1.c02.title', 'Make it personal')}</h1>
                <p className="text-sm leading-snug text-muted-foreground">{kids ? t('kidsp.give.refine_sub', 'Pick a budget with a grown-up, then what they enjoy.') : t('give1.c02.subtitle', 'Choose what you know. You can also choose No preference.')}</p>
              </div>
              <span className="mt-1 shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-primary">{t('give1.refine.step', 'Step 2 of 3')}</span>
            </motion.div>

            <motion.section {...enter(0.05)} id="give3-budget" aria-labelledby="give1-budget-h" className="space-y-2" data-testid="give3-budget">
              <h2 id="give1-budget-h" className="flex items-center justify-between gap-2 text-base font-extrabold text-navy">
                <span className="flex items-center gap-2">
                  <Wallet className="size-5 text-navy" strokeWidth={2} aria-hidden="true" />
                  {kids ? t('kids.give.budget', 'Choose a budget together') : t('give1.c02.budget_q', 'What can it cost?')}
                </span>
              </h2>
              {/* UI-C02: five chips, 3 + 2 on a phone; nothing preselected for a new visitor; "Alles" reads "Geen voorkeur" here. */}
              <div className="flex flex-wrap justify-center gap-2 sm:justify-start" role="group" aria-labelledby="give1-budget-h">
                {GIVE3_BUDGET_BANDS.map((b) => (
                  <Give3Pill key={b.key} selected={budget?.bandKey === b.key} onClick={() => setBudgetBand(b.key)} testId={`give3-budget-${b.key}`} className="min-h-11 w-[calc(33.333%-0.34rem)] min-w-0 px-1 text-sm sm:w-auto sm:px-4 [&>span]:hidden">
                    {b.key === 'any' ? t('give1.c02.no_pref', 'No preference') : locale === 'nl' ? b.nl.replace(' - ', '\u2013') : b.en.replace('-', '\u2013')}
                  </Give3Pill>
                ))}
              </div>
              {!budget && <p className="text-sm text-muted-foreground" data-testid="give1-budget-hint">{t('give1.c02.after_hint', 'After your choice you can refine further.')}</p>}
            </motion.section>

            {budget && (<>
            <motion.section {...enter(0.02)} aria-labelledby="give1-pref-h" className="flex shrink-0 flex-col gap-2 border-t border-border/60 pt-2.5" data-testid="give1-preferences">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 id="give1-pref-h" className="flex items-center gap-2 text-base font-extrabold text-navy">
                    <Sparkles className="size-5" strokeWidth={2} aria-hidden="true" />
                    {kids ? t('kids.give.interest', 'What do they enjoy?') : t('give1.c02.pref_q', 'What would make them happy?')}
                  </h2>
                  <p className="text-xs leading-snug text-muted-foreground">{t('give1.c02.pref_hint', 'Choose one or more interests.')}</p>
                </div>
              </div>
              {isLoading && (
                <div className="grid grid-cols-4 gap-2 lg:mx-auto lg:w-full lg:max-w-3xl" aria-busy="true">
                  {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="aspect-square w-full rounded-2xl" />)}
                </div>
              )}
              {isError && (
                <div role="alert" className="space-y-3 rounded-2xl bg-destructive/5 p-4 ring-1 ring-destructive/20" data-testid="give1-error">
                  <p className="text-sm font-semibold text-destructive">{t('give3.error.title', 'We could not load the options.')}</p>
                  <button type="button" onClick={() => refetch()} className="min-h-11 rounded-full border border-border bg-background px-4 text-sm font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    {t('give3.error.retry', 'Try again')}
                  </button>
                </div>
              )}
              {preferences.length > 0 && (
                // Give 1.0 brief section 03: the approved 4x2 photo grid (four per row, two rows)
                <div className="grid grid-cols-2 content-start gap-2 sm:grid-cols-4 lg:mx-auto lg:w-full lg:max-w-3xl [&>*]:aspect-[5/2] sm:[&>*]:aspect-[16/10]" role="group" aria-labelledby="give1-pref-h">
                  {preferences.map((p) => (
                    <PreferenceTile key={p.key} pref={p} label={give3Label(p, locale)} selected={p.is_all ? everything : preferenceKeys.includes(p.key)} onClick={() => togglePreference(p.key)} />
                  ))}
                </div>
              )}
            </motion.section>

            {taxonomy && !kids && <motion.div {...enter(0.05)}><Give1SpecificPreferences taxonomy={taxonomy} /></motion.div>}
            </>)}

            {confirmedZero && (
              <div role="status" className="space-y-2 rounded-2xl bg-muted/60 p-3.5 text-sm" data-testid="give1-zero">
                <p className="font-bold text-navy">{t('give1.s2.zero_title', 'No Gifts with these choices')}</p>
                <p className="text-muted-foreground">{t('give1.s2.zero_text', 'Change a choice to see Gifts.')}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => answers.clearAllStep2?.()} className="min-h-9 rounded-full border border-border bg-background px-3 text-xs font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="give1-zero-clear">{t('give1.s2.zero_clear', 'Clear specific preferences')}</button>
                  {budget?.bandKey !== 'any' && <button type="button" onClick={() => setBudgetBand('any')} className="min-h-9 rounded-full border border-border bg-background px-3 text-xs font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="give1-zero-budget">{t('give1.s2.zero_budget', 'Budget: Any')}</button>}
                  {!everything && <button type="button" onClick={() => answers.clearPreferences?.()} className="min-h-9 rounded-full border border-border bg-background px-3 text-xs font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="give1-zero-interests">{t('give1.s2.zero_interests', 'Interests: Everything')}</button>}
                </div>
              </div>
            )}

            {!budget && <p className="text-center text-sm text-muted-foreground" data-testid="give1-cta-hint">{t('give1.c02.cta_hint', 'First choose a budget or No preference.')}</p>}
            <Give3Cta
              inline
              label={t('give1.c02.cta', 'View gifts')}
              onClick={() => { track('give_step_completed', { step: 'preferences', budget_band: budget?.bandKey }); router.push('/give/review'); }}
              disabled={!canContinue}
              testId="give3-show-results"
            />
          </div>
        </Give3Wide>
      </div>
    </MotionConfig>
  );
}
