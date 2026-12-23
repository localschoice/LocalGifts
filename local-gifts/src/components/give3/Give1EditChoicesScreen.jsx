'use client';

/**
 * Developer Addendum 16 Nov 2026 (point 1) - "Wijzig je keuzes", opened only from the Step 3 results. ONE scrollable screen with the full
 * Step 1 (occasion, incl. refinement chips) and Step 2 (interests, required budget, optional specific preferences), preselected from the
 * saved answers. Choosing an occasion here never auto-advances.
 *   X       = cancel: the answers saved when this screen opened are restored, back to the same results.
 *   "Toon cadeaus" = apply: the edited answers stay, results recalculate (match3 keys on the answers).
 * The normal Step 1 / Step 2 journey is unchanged; the same tiles, chips and Specific preferences components are reused.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useWorldRouter } from '@/hooks/useWorldRouter';
import { X } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGive3Store } from '@/stores/give3Store';
import { useGiveStore } from '@/stores/giveStore';
import { useGiveTaxonomy3, useGive3Bootstrap, give3Label, useGive3Counts } from '@/hooks/useGive3';
import { GIVE3_BUDGET_BANDS } from '@/lib/give3Budget';
import { INITIAL_GIVE3_STATE, isEverythingSelected } from '@/lib/give3Rules';
import { cn } from '@/lib/utils';
import { Give3Header, Give3Wide, Give3Pill, Give3Cta } from './Give3Parts';
import { MomentTile } from './Give1MomentScreen';
import { PreferenceTile } from './Give1PreferencesScreen';
import { Give1SpecificPreferences } from './Give1SpecificPreferences';
import { useWorld } from '@/hooks/useWorld';
import { kidsMoments } from '@/lib/kids/give';

const DATA_KEYS = Object.keys(INITIAL_GIVE3_STATE);
const snapshotOf = (s) => JSON.parse(JSON.stringify(Object.fromEntries(DATA_KEYS.map((k) => [k, s[k]]))));

export function Give1EditChoicesScreen() {
  const { t, locale } = useLocalization();
  const router = useWorldRouter();
  const answers = useGive3Store();
  const { momentKey, occasionKey, budget, preferenceKeys, selectMoment, setRefinement, setBudgetBand, togglePreference } = answers;
  const everything = isEverythingSelected({ preferenceKeys });
  const { data: taxonomy } = useGiveTaxonomy3();
  const hydrated = useGive3Bootstrap(taxonomy);
  // LocalGifts for Kids: only the Kids occasions' Moments, no refinement chips and no adult-oriented specific preferences.
  const { kids } = useWorld();
  const moments = useMemo(() => (kids ? kidsMoments(taxonomy?.moments) : taxonomy?.moments ?? []), [taxonomy, kids]);
  const occasionByKey = new Map((taxonomy?.occasions ?? []).map((o) => [o.key, o]));

  // The answers as they were when the editor opened (taken once the store has its saved state), so X can restore them exactly.
  const snapshot = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (hydrated && !snapshot.current) { snapshot.current = snapshotOf(useGive3Store.getState()); setReady(true); }
  }, [hydrated]);

  const referencePoint = useGiveStore((s) => s.referencePoint);
  const radiusKm = useGiveStore((s) => s.radiusKm);
  const giveLoc = useMemo(() => ({ referencePoint, radiusKm }), [referencePoint, radiusKm]);
  const { data: countsData } = useGive3Counts(answers, giveLoc, { enabled: !!taxonomy?.step2 });
  const confirmedZero = countsData?.current_total === 0;

  const refinements = moments.find((m) => m.key === momentKey)?.refinement_keys ?? [];
  const pickMoment = (key) => {
    if (momentKey === key) return; // never toggles off, never advances
    selectMoment(key);
    const next = moments.find((m) => m.key === key)?.refinement_keys ?? [];
    if (occasionKey && !next.includes(occasionKey)) setRefinement(null);
  };
  const cancel = () => {
    if (snapshot.current) useGive3Store.setState(snapshot.current);
    router.push('/give/review');
  };
  const apply = () => router.push('/give/review');

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-full flex-col bg-gradient-to-b from-accent/40 via-background to-background" data-testid="give-edit">
        <Give3Header current="results" backHref="/give/review" />
        <Give3Wide className="space-y-5 pb-28 pt-2 lg:pb-10">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 text-center">
              <h1 className="text-[24px] font-extrabold leading-tight tracking-tight text-navy lg:text-4xl">{t('give1.edit.title', 'Change your choices')}</h1>
              <p className="text-sm text-muted-foreground">{t('give1.edit.subtitle', 'Adjust your occasion and preferences.')}</p>
            </div>
            <button type="button" onClick={cancel} aria-label={t('give1.edit.close', 'Close without changes')} className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-background text-navy hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="give-edit-close">
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>

          <section aria-labelledby="give-edit-occ" className="space-y-2">
            <h2 id="give-edit-occ" className="text-base font-extrabold text-navy">{t('give1.edit.occasion', 'Occasion')}</h2>
            <div className="grid grid-cols-3 gap-2 lg:gap-3 [&>*]:aspect-[4/3]">
              {moments.map((m) => (
                <MomentTile key={m.key} moment={m} selected={momentKey === m.key} onClick={() => pickMoment(m.key)} label={give3Label(m, locale)} />
              ))}
            </div>
            {!kids && refinements.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1" data-testid="give-edit-refine">
                {refinements.map((k) => {
                  const o = occasionByKey.get(k); if (!o) return null;
                  const on = occasionKey === k;
                  return (
                    <button key={k} type="button" aria-pressed={on} onClick={() => setRefinement(k)} className={cn('min-h-10 rounded-full border px-3.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', on ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-navy')} data-testid={`give-edit-refine-${k}`}>
                      {give3Label(o, locale)}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section aria-labelledby="give-edit-pref" className="space-y-2">
            <h2 id="give-edit-pref" className="text-base font-extrabold text-navy">{t('give1.edit.direction', 'Which gift fits?')}</h2>
            <div className="grid grid-cols-4 gap-2 [&>*]:aspect-[4/5] sm:[&>*]:aspect-[16/10]">
              {(taxonomy?.preferences ?? []).map((p) => (
                <PreferenceTile key={p.key} pref={p} label={give3Label(p, locale)} selected={p.is_all ? everything : preferenceKeys.includes(p.key)} onClick={() => togglePreference(p.key)} />
              ))}
            </div>
          </section>

          <section aria-labelledby="give-edit-budget" className="space-y-2" data-testid="give-edit-budget">
            <h2 id="give-edit-budget" className="text-base font-extrabold text-navy">{t('give1.edit.budget', 'Budget')}</h2>
            <div className="flex flex-wrap gap-2">
              {GIVE3_BUDGET_BANDS.map((b) => (
                <Give3Pill key={b.key} selected={budget?.bandKey === b.key} onClick={() => setBudgetBand(b.key)} testId={`give-edit-budget-${b.key}`} className="min-h-10 px-3.5 text-sm [&>span]:hidden">
                  {b.key === 'any' ? t('give1.c02.no_pref', 'No preference') : locale === 'nl' ? b.nl.replace(' - ', '–') : b.en.replace('-', '–')}
                </Give3Pill>
              ))}
            </div>
          </section>

          {taxonomy && ready && !kids && <Give1SpecificPreferences taxonomy={taxonomy} />}

          <Give3Cta inline label={t('give1.edit.apply', 'Show gifts')} onClick={apply} disabled={!budget || confirmedZero} testId="give-edit-apply" />
        </Give3Wide>
      </div>
    </MotionConfig>
  );
}
