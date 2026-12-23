'use client';

/**
 * LocalGifts 1.0 Give - Screen 1 "What is the occasion?" (/give/wish). Nine Moments (Birthday ... For Myself), pick one, nothing mandatory
 * beyond that. A specific occasion in the URL (?occasion=christmas) preselects its Moment; the occasion itself stays separate context.
 * Replaces the goal / subgoal / Wish screen; that taxonomy is untouched in the database, it is just no longer shown here.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { useWorldRouter } from '@/hooks/useWorldRouter';
import { MotionConfig, motion } from 'motion/react';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGive3Store } from '@/stores/give3Store';
import { useEnsureDefaultGiveReferenceLocation } from '@/hooks/useGive';
import { useGiveStore } from '@/stores/giveStore';
import { useCalendarContextStore } from '@/stores/calendarContextStore';
import { RELATIONSHIP_KEYS } from '@/lib/calendarGive';
import { useGiveTaxonomy3, useGive3Bootstrap, give3Label } from '@/hooks/useGive3';
import { give3MomentIcon, give3MomentTone, Give3Icon } from '@/lib/give3Icons';
import { cn } from '@/lib/utils';
import { useGive3Stagger } from '@/lib/give3Motion';
import { Give3Header, Give3Title, Give3Wide, Give3PhotoTile } from './Give3Parts';
import { track, useTrackOnce } from '@/lib/tracking';
import { giveOccasionForPage } from '@/lib/occasionPages';
import { useWorld } from '@/hooks/useWorld';
import { KIDS_OCCASIONS, KIDS_RECIPIENTS, KIDS_UNKNOWN_PATCH, kidsOccasionOf, kidsOccasionPatch, getKidsRecipient, subscribeKidsRecipient } from '@/lib/kids/give';

export function MomentTile({ moment, selected, onClick, label }) {
  const tone = give3MomentTone(moment);
  return (
    <Give3PhotoTile
      src={`/give-tiles/m-${moment.key}.jpg`}
      icon={<Give3Icon icon={give3MomentIcon(moment)} className={cn('size-[52%]', tone.text)} strokeWidth={2} aria-hidden="true" />}
      label={label}
      selected={selected}
      onClick={onClick}
      testId={`give1-moment-${moment.key}`}
    />
  );
}

export function Give1MomentScreen() {
  const { t, locale } = useLocalization();
  const router = useWorldRouter();
  const sp = useSearchParams();
  const momentKey = useGive3Store((s) => s.momentKey);
  const selectMoment = useGive3Store((s) => s.selectMoment);
  const occasionKey = useGive3Store((s) => s.occasionKey);
  const setRefinement = useGive3Store((s) => s.setRefinement);
  const skipMoment = useGive3Store((s) => s.skipMoment);
  const [other, setOther] = useState(false);
  const [otherText, setOtherText] = useState('');
  useTrackOnce('give_opened'); // tracking option B
  // LocalGifts for Kids: the Kids occasions (lib/kids/give.js) instead of the nine Moments, and the recipient tile chosen on Kids Give.
  const { kids } = useWorld();
  const kidsRecipient = useSyncExternalStore(subscribeKidsRecipient, getKidsRecipient, () => null);
  const preferenceKeys = useGive3Store((s) => s.preferenceKeys);
  const momentNeutral = useGive3Store((s) => s.momentNeutral);
  const applyShortcut = useGive3Store((s) => s.applyShortcut);

  // Opened from a Gift Calendar occasion or reminder: the person (and how they are known) and the calendar entry arrive in the link, so checkout can
  // prefill the recipient and tag the purchase to that occasion. Applied once; they are ordinary editable answers afterwards.
  const setRecipientName = useGiveStore((s) => s.setRecipientName);
  const setRecipientRelationship = useGiveStore((s) => s.setRecipientRelationship);
  const setCalendar = useCalendarContextStore((s) => s.set);
  useEffect(() => {
    const recipient = sp.get('recipient');
    const relationship = sp.get('relationship');
    const calType = sp.get('cal_type');
    const calId = sp.get('cal_id');
    const calYear = Number(sp.get('cal_year'));
    const calDate = /^\d{4}-\d{2}-\d{2}$/.test(sp.get('cal_date') ?? '') ? sp.get('cal_date') : null;
    if (recipient) setRecipientName(recipient.slice(0, 80));
    if (relationship && RELATIONSHIP_KEYS.includes(relationship)) setRecipientRelationship(relationship);
    if ((calType === 'holiday' || calType === 'personal_date') && calId && Number.isInteger(calYear)) setCalendar(calType, calId, calYear, calDate);
  }, [sp, setRecipientName, setRecipientRelationship, setCalendar]);

  useEnsureDefaultGiveReferenceLocation();
  const { data: taxonomy, isLoading, isError, refetch } = useGiveTaxonomy3();
  const entryParams = useMemo(() => ({ moment: sp.get('moment'), occasion: sp.get('occasion'), business: sp.get('business') }), [sp]);
  useGive3Bootstrap(taxonomy, entryParams);

  const moments = useMemo(() => taxonomy?.moments ?? [], [taxonomy]);
  const stagger = useGive3Stagger(moments.length, { delay: 0.1 });
  const chosen = moments.some((m) => m.key === momentKey);

  const refinementsOf = (key) => moments.find((m) => m.key === key)?.refinement_keys ?? [];
  const occasionByKey = new Map((taxonomy?.occasions ?? []).map((o) => [o.key, o]));
  const openMoment = moments.find((m) => m.key === momentKey && refinementsOf(m.key).length > 0) ?? null;

  // ONE MASTER 13 Nov §02: a valid canonical occasion/moment in the link (Gift Calendar, banner, deep link) opens Step 2 directly;
  // Step 1 counts as done. Unknown strings change nothing and the normal Step 1 shows.
  const deepLinked = useMemo(() => {
    const occ = entryParams.occasion; const mom = entryParams.moment;
    return !!taxonomy && ((occ && (taxonomy.occasions ?? []).some((o) => o.key === occ)) || (mom && moments.some((m) => m.key === mom)));
  }, [taxonomy, entryParams, moments]);
  // #72: remember the Give Home occasion page only for a deep link from it (its page key must map to this occasion); any other entry
  // into Step 1 is regular Give again.
  const setOccasionPage = useGive3Store((st) => st.setOccasionPage);
  const pageParam = sp.get('page');
  useEffect(() => {
    if (!taxonomy) return;
    setOccasionPage(deepLinked && pageParam && giveOccasionForPage(pageParam) === entryParams.occasion ? pageParam : null);
  }, [taxonomy, deepLinked, pageParam, entryParams.occasion, setOccasionPage]);
  useEffect(() => {
    if (deepLinked && momentKey) router.replace('/give/personalise');
  }, [deepLinked, momentKey, router]);

  const advance = (key) => {
    track('give_step_completed', { step: 'moment', moment: key }); // tracking option B
    router.push('/give/personalise');
  };
  const selectAndAdvance = (key) => {
    if (refinementsOf(key).length > 0) {
      // A broad moment: stay here and offer its four refinements + Anders inline; a different parent clears an incompatible child.
      if (momentKey !== key) { selectMoment(key); if (occasionKey && !refinementsOf(key).includes(occasionKey)) setRefinement(null); }
      setOther(false);
      return;
    }
    // A direct moment: saving it IS the continue action (no redundant confirmation). Tapping the chosen one again just continues.
    if (momentKey !== key) selectMoment(key);
    if (occasionKey) setRefinement(null);
    advance(key);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-full min-h-[560px] flex-col lg:h-auto bg-gradient-to-b from-accent/40 via-background to-background">
        <Give3Header current="wish" backHref="/give" />
        <Give3Wide className="flex min-h-0 flex-1 flex-col lg:flex-none pb-4 pt-2 lg:pb-10">
          <div className="flex min-h-0 flex-1 flex-col lg:flex-none gap-3 lg:gap-5">
            {kids ? (
              <Give3Title
                center
                compact
                title={t('kids.give.step2', 'Why would you like to surprise them?')}
                subtitle={kidsRecipient ? t('kidsp.give.for', 'For {name}').replace('{name}', t(KIDS_RECIPIENTS.find((r) => r.key === kidsRecipient).labelKey, '')) : null}
              />
            ) : (
              <Give3Title center compact title={t('give1.moment.title', 'What is the occasion?')} subtitle={t('give1.moment.subtitle', 'Pick the moment you are giving for.')} />
            )}

            {isLoading && (
              <div className="grid flex-1 grid-cols-3 grid-rows-3 gap-2" data-testid="give1-loading" aria-busy="true">
                {Array.from({ length: 9 }).map((_, i) => <Skeleton key={i} className="size-full rounded-2xl" />)}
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
            {!isLoading && !isError && moments.length === 0 && (
              <p className="rounded-2xl bg-muted/50 p-4 text-sm text-muted-foreground" data-testid="give1-empty">{t('give3.empty', 'No options available right now.')}</p>
            )}

            {kids && moments.length > 0 && (
              <section aria-label={t('give1.moment.aria', 'Occasions')} className="flex min-h-0 flex-1 flex-col lg:flex-none" data-testid="kids-give-occasions">
                <motion.div {...stagger} className="grid min-h-0 flex-1 grid-cols-2 content-start gap-2 sm:grid-cols-3 lg:mx-auto lg:w-full lg:max-w-3xl lg:flex-none lg:gap-4 [&>*]:aspect-[4/3]">
                  {KIDS_OCCASIONS.filter((o) => moments.some((m) => m.key === o.moment)).map((o) => {
                    const moment = moments.find((m) => m.key === o.moment);
                    const tone = give3MomentTone(moment);
                    return (
                      <Give3PhotoTile
                        key={o.key}
                        src={`/give-tiles/${o.img}.jpg`}
                        icon={<Give3Icon icon={give3MomentIcon(moment)} className={cn('size-[52%]', tone.text)} strokeWidth={2} aria-hidden="true" />}
                        label={t(o.labelKey, o.key)}
                        selected={kidsOccasionOf({ momentKey, momentNeutral, preferenceKeys }) === o.key}
                        onClick={() => {
                          applyShortcut(kidsOccasionPatch(o, { preferenceKeys }, (taxonomy?.preferences ?? []).some((p) => p.key === o.preference)));
                          advance(o.moment);
                        }}
                        testId={`kids-give-occasion-${o.key}`}
                      />
                    );
                  })}
                </motion.div>
              </section>
            )}

            {!kids && moments.length > 0 && (
              <section aria-label={t('give1.moment.aria', 'Occasions')} className="flex min-h-0 flex-1 flex-col lg:flex-none">
                <motion.div {...stagger} className="grid min-h-0 flex-1 grid-cols-3 grid-rows-[repeat(3,minmax(0,168px))] content-start gap-2 lg:mx-auto lg:w-full lg:max-w-3xl lg:flex-none lg:grid-rows-none lg:auto-rows-auto lg:gap-4">
                  {moments.map((m, i) => (
                    <MomentTile key={m.key} moment={m} selected={momentKey === m.key} onClick={() => selectAndAdvance(m.key)} label={give3Label(m, locale)} />
                  ))}
                </motion.div>
              </section>
            )}

            {!kids && openMoment && (
              <section aria-label={t('give1.moment.refine_q', 'Which occasion?')} className="space-y-2.5 rounded-2xl bg-card p-3.5 shadow-sm ring-1 ring-black/5 lg:mx-auto lg:w-full lg:max-w-3xl" data-testid="give1-refine">
                <p className="text-sm font-extrabold text-navy">{give3Label(openMoment, locale)} · <span className="font-semibold text-muted-foreground">{t('give1.moment.refine_q', 'Which occasion?')}</span></p>
                <div className="flex flex-wrap gap-2">
                  {refinementsOf(openMoment.key).map((k) => {
                    const o = occasionByKey.get(k); if (!o) return null;
                    const on = occasionKey === k;
                    return (
                      <button key={k} type="button" aria-pressed={on} onClick={() => { setOther(false); setRefinement(k); }} className={cn('min-h-10 rounded-full border px-3.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', on ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-navy')} data-testid={`give1-refine-${k}`}>
                        {give3Label(o, locale)}
                      </button>
                    );
                  })}
                  <button type="button" aria-pressed={other} onClick={() => { setOther((v) => !v); if (occasionKey) setRefinement(null); }} className={cn('min-h-10 rounded-full border px-3.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', other ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-navy')} data-testid="give1-refine-other">
                    {t('give1.moment.other', 'Other')}
                  </button>
                </div>
                {other && (
                  // free text is context only: it never becomes a matching tag and never blocks continuing
                  <input value={otherText} onChange={(e) => setOtherText(e.target.value.slice(0, 80))} placeholder={t('give1.moment.other_placeholder', 'Which occasion? (optional)')} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="give1-refine-other-text" />
                )}
                <button type="button" onClick={() => advance(openMoment.key)} className="h-12 w-full rounded-2xl bg-primary text-base font-bold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" data-testid="give1-refine-next">
                  {t('give1.moment.next', 'Next')}
                </button>
              </section>
            )}

            {kids ? (
              <button type="button" onClick={() => { applyShortcut(KIDS_UNKNOWN_PATCH); track('give_step_completed', { step: 'moment', moment: null }); router.push('/give/personalise'); }} className="mx-auto min-h-11 px-3 text-sm font-semibold text-muted-foreground underline underline-offset-2 hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="kids-give-unknown">
                {t('kids.give.unknown', "I'm not sure yet")}
              </button>
            ) : (
            <button type="button" onClick={() => { skipMoment(); track('give_step_completed', { step: 'moment', moment: null }); router.push('/give/personalise'); }} className="mx-auto min-h-10 px-3 text-sm font-semibold text-muted-foreground underline underline-offset-2 hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="give1-skip">
              {t('give1.moment.skip', 'Skip')}
            </button>
            )}
          </div>
        </Give3Wide>
      </div>
    </MotionConfig>
  );
}
