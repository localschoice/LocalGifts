'use client';

/**
 * Review #19 - consumer onboarding ("Maak LocalGifts van jou").
 *
 * Three steps, matching the client mock:
 *   1. Welcome - city photo, "Make it personal"
 *   2. "What do you really love to receive?" - the app's own categories as
 *      expandable groups (image from the categories endpoint, subcategories as chips)
 *   3. "What do you like to give?" - "Same as for me" switch (on by default),
 *      the same groups, still editable
 *
 * It is entered right after a NEW account verifies its email and stays until
 * the customer finishes or skips. The status, the current step and every
 * selection are saved in the database as they go (see
 * `lg_customer_preferences`, migration 178), so a refresh, another tab or
 * another device resumes at the same step with the same choices, and the
 * customer shell sends a still-pending customer back here (OnboardingGate).
 */
import { useRef, useState, useEffect } from 'react';
import Image from 'next/image';
import { CONSUMER_LOGO } from '@/lib/brandAssets';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Gift, Loader2 } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useBrowsableCategories } from '@/hooks/useMainCategories';
import { useUpdateProfileMutation } from '@/hooks/useCustomerProfile';
import { useOnboardingQuery, useSaveOnboarding, useCompleteOnboarding, useSkipOnboarding } from '@/hooks/useOnboarding';
import { Skeleton } from '@/components/ui/skeleton';
import { InterestGroups } from './InterestGroups';
import { FullScreenLoader } from '@/components/shared/FullScreenLoader';

const SAVE_DEBOUNCE_MS = 500;

/** Server preferences -> the editable draft. */
function toDraft(prefs) {
  const receive = { slugs: prefs?.category_slugs ?? [], subIds: prefs?.receive_subcategory_ids ?? [] };
  const same = prefs?.give_same_as_receive !== false;
  return {
    receive,
    giveSame: same,
    give: same ? receive : { slugs: prefs?.give_category_slugs ?? [], subIds: prefs?.give_subcategory_ids ?? [] },
  };
}

/** Draft -> the PATCH body (what is stored for "give" when it mirrors receive is the mirror itself). */
function toPayload(draft) {
  const give = draft.giveSame ? draft.receive : draft.give;
  return {
    category_slugs: draft.receive.slugs,
    receive_subcategory_ids: draft.receive.subIds,
    give_same_as_receive: draft.giveSame,
    give_category_slugs: give.slugs,
    give_subcategory_ids: give.subIds,
  };
}

function Progress({ step }) {
  return (
    <div className="flex flex-col items-end gap-1.5" aria-label={`${step} / 3`}>
      <span className="text-xs font-semibold tabular-nums">{step} / 3</span>
      <span className="flex gap-1.5" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <span key={i} className={`size-1.5 rounded-full ${i <= step ? 'bg-primary' : 'bg-current opacity-30'}`} />
        ))}
      </span>
    </div>
  );
}

/**
 * NL / EN switch, on every onboarding step. Same behaviour as Profile ->
 * Language: it changes the app language at once and saves it on the account.
 */
function LanguageToggle({ light }) {
  const { locale, setLocale } = useLocalization();
  const updateProfile = useUpdateProfileMutation();

  function pick(next) {
    if (next === locale) return;
    setLocale(next);
    updateProfile.mutate({ locale: next });
  }

  return (
    <div role="group" aria-label="Language / Taal" className={`flex rounded-full p-0.5 text-xs font-semibold ${light ? 'bg-white/20 text-white backdrop-blur-sm' : 'bg-muted text-navy'}`}>
      {[['nl', 'NL'], ['en', 'EN']].map(([value, label]) => (
        <button
          key={value}
          type="button"
          onClick={() => pick(value)}
          aria-pressed={locale === value}
          className={`rounded-full px-2.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${locale === value ? (light ? 'bg-white text-navy' : 'bg-primary text-primary-foreground') : ''}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Logo({ light }) {
  return (
    // Review #32 - the official dark logo (red symbol, white letters) on dark backgrounds, not a filtered copy of the light one.
    <Link href="/home" aria-label="LocalGifts, Home" className="inline-flex">
      {light
        ? <Image src={CONSUMER_LOGO.dark} alt="LocalGifts" width={1421} height={326} priority className="h-auto w-[110px]" />
        : <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={217} height={66} priority className="h-9 w-auto object-contain mix-blend-multiply" />}
    </Link>
  );
}

// W06: a guest who came for the Gift Calendar finishes here on the way back to it.
function exitPath() {
  const next = new URLSearchParams(window.location.search).get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/home';
}

export function OnboardingScreen() {
  const router = useRouter();
  const { t } = useLocalization();
  const { data, isLoading } = useOnboardingQuery();
  const { data: categories, isLoading: categoriesLoading } = useBrowsableCategories();
  const save = useSaveOnboarding();
  const complete = useCompleteOnboarding();
  const skip = useSkipOnboarding();

  const [draft, setDraft] = useState(null); // null until the customer changes something; the server copy is the base
  const [stepOverride, setStepOverride] = useState(null);
  const timer = useRef(null);

  // Not (or no longer) in onboarding -> back into the app.
  const status = data?.status;
  useEffect(() => {
    if (data && status !== 'pending') router.replace(exitPath());
  }, [data, status, router]);

  if (isLoading || !data || status !== 'pending') {
    return <FullScreenLoader />;
  }

  const step = stepOverride ?? data.step ?? 1;
  const d = draft ?? toDraft(data.preferences);

  function persist(nextDraft, nextStep) {
    if (timer.current) clearTimeout(timer.current);
    return save.mutateAsync({ ...toPayload(nextDraft), ...(nextStep ? { step: nextStep } : {}) }).catch(() => {});
  }

  function change(nextDraft) {
    setDraft(nextDraft);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => persist(nextDraft), SAVE_DEBOUNCE_MS);
  }

  function goTo(nextStep) {
    setStepOverride(nextStep);
    persist(d, nextStep);
    window.scrollTo({ top: 0 });
  }

  async function handleDone() {
    await persist(d, 3);
    await complete.mutateAsync().catch(() => {});
    router.replace(exitPath());
  }

  async function handleSkip() {
    if (timer.current) clearTimeout(timer.current);
    await skip.mutateAsync().catch(() => {});
    router.replace(exitPath());
  }

  const busy = complete.isPending || skip.isPending;
  const skipLink = (
    <button type="button" onClick={handleSkip} disabled={busy} className="text-sm font-medium underline-offset-4 hover:underline disabled:opacity-50">
      {t('onboarding.skip', 'Skip for now')}
    </button>
  );

  // ── Step 1: welcome ───────────────────────────────────────────────────────
  if (step === 1) {
    return (
      <div className="relative min-h-dvh overflow-hidden bg-[#0b0d1a] text-white">
        {/* Mobile: portrait photo. Desktop: landscape (castle on the right, calm left for the text). */}
        {/* eslint-disable-next-line @next/next/no-img-element -- local static asset */}
        <img src="/onboarding/welcome-mobile.jpg" alt="" aria-hidden="true" className="absolute inset-0 size-full object-cover object-top md:hidden" />
        {/* eslint-disable-next-line @next/next/no-img-element -- local static asset */}
        <img src="/onboarding/welcome-desktop.jpg" alt="" aria-hidden="true" className="absolute inset-0 hidden size-full object-cover md:block" />
        <div aria-hidden="true" className="absolute inset-0 bg-linear-to-t from-black/90 via-black/35 to-black/10 md:bg-linear-to-r md:from-black/80 md:via-black/30 md:to-transparent" />

        <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between px-6 pb-8 pt-6 md:mx-0 md:max-w-xl md:px-14 md:py-12">
          <div className="flex items-start justify-between gap-3">
            <Logo light />
            <div className="flex items-start gap-3">
              <LanguageToggle light />
              <Progress step={1} />
            </div>
          </div>

          <div>
            <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-tight md:text-5xl">{t('onboarding.welcome_title', 'Make LocalGifts yours')}</h1>
            <p className="mt-4 max-w-sm text-base leading-snug text-white/90">{t('onboarding.welcome_sub1', 'The better we know your taste, the less you have to search.')}</p>
            <span aria-hidden="true" className="my-4 block h-0.5 w-12 bg-primary" />
            <p className="max-w-sm text-sm leading-snug text-white/85">{t('onboarding.welcome_sub2', 'Choose what you love to receive and to give. We make the rest more personal.')}</p>

            <button
              type="button"
              onClick={() => goTo(2)}
              className="mt-7 flex h-14 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-bold text-primary-foreground shadow-lg transition-transform active:scale-[0.98] md:max-w-sm"
            >
              {t('onboarding.welcome_cta', 'Make it personal')} <ArrowRight className="size-5" aria-hidden="true" />
            </button>
            <p className="mt-3 text-center text-xs text-white/80 md:max-w-sm">{t('onboarding.welcome_note', 'Takes less than a minute')}</p>
            <div className="mt-2 text-center text-white/90 md:max-w-sm">{skipLink}</div>
          </div>
        </div>
      </div>
    );
  }

  // ── Steps 2 and 3: choose categories ──────────────────────────────────────
  const isGive = step === 3;
  const value = isGive ? d.give : d.receive;

  function onGroupsChange(next) {
    if (isGive) change({ ...d, giveSame: false, give: next });
    else change({ ...d, receive: next, give: d.giveSame ? next : d.give });
  }

  function toggleSame() {
    if (d.giveSame) change({ ...d, giveSame: false, give: d.receive });
    else change({ ...d, giveSame: true, give: d.receive });
  }

  return (
    <div className="min-h-dvh bg-background pb-32">
      <div className="mx-auto w-full max-w-xl px-5">
        <header className="flex items-center justify-between gap-3 pb-4 pt-4">
          <button type="button" onClick={() => goTo(step - 1)} aria-label={t('onboarding.back', 'Back')} className="flex size-10 items-center justify-center rounded-full text-navy transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <ArrowLeft className="size-5" aria-hidden="true" />
          </button>
          <Logo />
          <div className="flex items-start gap-3 text-navy">
            <LanguageToggle />
            <Progress step={step} />
          </div>
        </header>

        <h1 className="mt-2 text-[28px] font-extrabold leading-tight text-navy">
          {isGive ? t('onboarding.give_title', 'What do you like to give?') : t('onboarding.receive_title', 'What do you really love to receive?')}
        </h1>
        <p className="mt-2 text-[15px] leading-snug text-muted-foreground">
          {isGive ? t('onboarding.give_sub', 'We just copied your choices. Adjust them if you like.') : t('onboarding.receive_sub', 'Pick what suits you. You can make it as specific as you like.')}
        </p>

        {isGive && (
          <div className="mt-5 space-y-2.5">
            <div className="flex items-center gap-3 rounded-2xl border border-border/70 bg-background p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Gift className="size-5" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span id="same-label" className="block text-[15px] font-bold text-navy">{t('onboarding.same_title', 'Same as for me')}</span>
                <span className="block text-xs text-muted-foreground">{d.giveSame ? t('onboarding.same_on', 'All choices copied.') : t('onboarding.same_off', 'Your own choices for giving.')}</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={d.giveSame}
                aria-labelledby="same-label"
                onClick={toggleSame}
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${d.giveSame ? 'bg-primary' : 'bg-muted'}`}
              >
                <span className="absolute top-0.5 size-6 rounded-full bg-white shadow transition-all" style={{ left: d.giveSame ? '22px' : '2px' }} />
              </button>
            </div>
            <p className="rounded-xl bg-muted/60 px-3.5 py-2.5 text-xs text-muted-foreground">{t('onboarding.give_info', 'You can still adjust every choice below separately.')}</p>
          </div>
        )}

        <div className="mt-5">
          {categoriesLoading ? (
            <div className="space-y-2.5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[4.5rem] w-full rounded-2xl" />)}</div>
          ) : (
            <InterestGroups categories={categories ?? []} slugs={value.slugs} subIds={value.subIds} onChange={onGroupsChange} />
          )}
        </div>

        <div className="mt-6 text-center text-muted-foreground">{skipLink}</div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 bg-linear-to-t from-background via-background to-transparent px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-6">
        <div className="mx-auto max-w-xl">
          <button
            type="button"
            onClick={isGive ? handleDone : () => goTo(3)}
            disabled={busy}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-bold text-primary-foreground shadow-lg transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            {busy ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <>{isGive ? t('onboarding.done', 'Done') : t('onboarding.receive_cta', 'This suits me')} <ArrowRight className="size-5" aria-hidden="true" /></>}
          </button>
        </div>
      </div>
    </div>
  );
}
