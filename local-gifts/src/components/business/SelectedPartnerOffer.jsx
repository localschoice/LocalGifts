'use client';

/**
 * Selected Partners (client brief 15 Dec 2026, V3): Step 4 for a business Admin approved with a private annual offer
 * (3, 6 or 9 months free). Same page as the Standard offer (LaunchPartnerOffer), but the price block shows the assigned
 * annual fee, the VAT line and the total that is actually charged, and payment needs the subscription terms accepted
 * (the server refuses `terms_not_accepted` otherwise). Amounts come from the server's offer, never computed here.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Inter_Tight } from 'next/font/google';
import { motion } from 'motion/react';
import { ArrowRight, Check, Gift, Loader2, Lock } from 'lucide-react';
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { OnboardingGiftSummary, OnboardingSupportLine } from './OnboardingGiftSummary';
import { StorePreviewCta } from './StorePreviewCta';
import { MollieConnectCard } from './MollieConnectCard';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { LG_SUBSCRIPTION_PLAN } from '@/lib/constants/subscription';
import { useSelectPlan } from '@/hooks/useSubscription';

const display = Inter_Tight({ subsets: ['latin'], weight: ['800', '900'], display: 'swap' });

const fadeUp = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.35, ease: 'easeOut' } },
};

/** €99 / €74,25 (NL) or €99 / €74.25 (EN): whole euros without decimals. */
export function formatOfferEuro(cents, locale) {
  const euros = cents / 100;
  const whole = Number.isInteger(euros);
  return new Intl.NumberFormat(locale === 'nl' ? 'nl-NL' : 'en-IE', {
    style: 'currency', currency: 'EUR', minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2,
  }).format(euros).replace(/\s/g, '');
}

/** The five subscription terms in a bottom sheet; "accept" ticks the caller's terms checkbox. Also used on the plan page (rejoin). */
export function OfferTermsSheet({ open, onOpenChange, onAccept, fill }) {
  const { t } = useBusinessLocalization();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent data-testid="sp-terms-sheet">
        <SheetHeader>
          <SheetTitle className="text-lg font-bold text-neutral-950">{t('sp.terms_title', 'Subscription terms')}</SheetTitle>
        </SheetHeader>
        <SheetBody className="px-5 pb-2">
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-snug text-neutral-700" data-testid="sp-terms">
            {['sp.t1', 'sp.t2', 'sp.t3', 'sp.t4', 'sp.t5'].map((k) => <li key={k}>{fill(t(k, ''))}</li>)}
          </ol>
        </SheetBody>
        <SheetFooter>
          <button type="button" onClick={onAccept} data-testid="sp-terms-accept" className="flex h-11 w-full items-center justify-center rounded-xl bg-primary font-bold text-primary-foreground">
            {t('sp.terms', 'I agree to the subscription terms.')}
          </button>
          <button type="button" onClick={() => onOpenChange(false)} className="mt-2 flex h-10 w-full items-center justify-center rounded-xl text-sm font-semibold text-neutral-700" data-testid="sp-terms-close">
            {t('sp.close', 'Close')}
          </button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export function SelectedPartnerOffer({ offer, payoutComplete, onLeaving, gift }) {
  const { t, locale } = useBusinessLocalization();
  const selectPlan = useSelectPlan();
  const [accepted, setAccepted] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [termsError, setTermsError] = useState(false);
  const [checkoutError, setCheckoutError] = useState(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const onShow = (e) => { if (e.persisted) setLeaving(false); };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  const eur = (c) => formatOfferEuro(c, locale);
  const fill = (s) => s.replaceAll('{N}', String(offer.free_months)).replaceAll('{fee}', eur(offer.annual_fee_cents)).replaceAll('{total}', eur(offer.total_cents));

  async function pay() {
    if (!accepted) { setTermsError(true); return; }
    setCheckoutError(null);
    setLeaving(true);
    onLeaving?.(true);
    try {
      const { checkoutUrl } = await selectPlan.mutateAsync({ planType: LG_SUBSCRIPTION_PLAN.DAY_ONE, termsAccepted: true });
      window.location.href = checkoutUrl;
    } catch (err) {
      setLeaving(false);
      onLeaving?.(false);
      const code = err.response?.data?.error;
      setCheckoutError(code === 'already_active'
        ? t('lp.card.alreadyActive', 'This business already has an active subscription.')
        : code === 'terms_not_accepted' ? t('sp.terms_needed', 'Please accept the subscription terms to continue.')
          : t('lp.card.error', 'Could not start checkout. Please try again.'));
    }
  }

  const busy = selectPlan.isPending || leaving;
  const bullets = ['sp.b1', 'sp.b2', 'sp.b3'];
  const bulletFallback = { 'sp.b1': '12 months of full access', 'sp.b2': 'Create and sell unlimited Gifts', 'sp.b3': '0% sales commission' };
  const saving = offer.standard_fee_cents - offer.annual_fee_cents;

  // Client feedback (17 Dec 2026): Step 4 compact and conversion-focused, especially on phones - the offer, the saving, the
  // final price and the pay button are all in the first screen; the terms open in a sheet instead of lengthening the page.
  return (
    <motion.div initial="hidden" animate="visible" transition={{ staggerChildren: 0.06 }} className="flex w-full flex-col gap-3 sm:gap-4" data-testid="selected-partner">
      <motion.div variants={fadeUp} className="space-y-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold uppercase tracking-[0.16em]">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800 normal-case tracking-normal text-xs" data-testid="sp-approved">
            <Check className="size-3" strokeWidth={3.5} aria-hidden="true" />{t('sp.approved_short', 'Approved')}
          </span>
          <span className="text-primary">{t('sp.eyebrow', 'LOCALGIFTS · SELECTED PARTNER')}</span>
        </p>
        <h1 className={`${display.className} text-[30px] font-[900] leading-[1.02] tracking-[-0.035em] text-neutral-950 sm:text-[44px]`}>{t('sp.title', 'Welcome to our selection.')}</h1>
        <p className="text-[15px] leading-snug text-neutral-700 sm:text-base">{t('sp.intro', 'Your business has been personally selected for our launch in the Haarlem area.')}</p>
      </motion.div>

      <motion.section variants={fadeUp} className="rounded-2xl bg-white p-4 shadow-md ring-1 ring-black/5 sm:p-5" data-testid="sp-offer">
        <div className="flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-2">
            <Gift className="size-5 shrink-0 text-primary" strokeWidth={1.8} aria-hidden="true" />
            <span className={`${display.className} text-[22px] font-[900] leading-none tracking-[-0.03em] text-neutral-950`} data-testid="sp-months">{fill(t('sp.months', '{N} months free.'))}</span>
          </p>
          <span className="shrink-0 rounded-full bg-primary px-2.5 py-1 text-sm font-extrabold text-primary-foreground" data-testid="sp-benefit">−{offer.benefit_percent}%</span>
        </div>

        <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
          <span className="text-xl text-neutral-400 line-through" data-testid="sp-standard">{eur(offer.standard_fee_cents)}</span>
          <span className={`${display.className} text-[40px] font-[900] leading-none tracking-[-0.05em] text-neutral-950 sm:text-[48px]`} data-testid="sp-fee">{eur(offer.annual_fee_cents)}</span>
          <span className="text-base text-neutral-500">{t('sp.per_year', '/ year')} {t('sp.excl_vat', 'excl. VAT')}</span>
        </div>
        <p className="mt-1 text-sm font-semibold text-emerald-700" data-testid="sp-saving">{t('sp.save', 'You save {saving} per year').replace('{saving}', eur(saving))}</p>

        <dl className="mt-2.5 flex items-end justify-between gap-3 border-t border-neutral-200 pt-2.5" data-testid="sp-breakdown">
          <div>
            <dt className="text-sm font-bold text-neutral-950">{t('sp.row_total', 'Total payable')}</dt>
            <dd className="text-xs text-neutral-500">{eur(offer.annual_fee_cents)} + {t('sp.row_vat', 'VAT 21%')} {eur(offer.vat_cents)}</dd>
          </div>
          <dd className={`${display.className} text-[28px] font-[900] leading-none tracking-[-0.03em] text-neutral-950`} data-testid="sp-total">{eur(offer.total_cents)}</dd>
        </dl>

        <div className="mt-3 flex items-start justify-between gap-2">
          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-neutral-800">
            <input type="checkbox" checked={accepted} data-testid="sp-terms-check"
              onChange={(e) => { setAccepted(e.target.checked); if (e.target.checked) setTermsError(false); }}
              className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" aria-invalid={termsError || undefined} />
            <span>{t('sp.terms', 'I agree to the subscription terms.')}</span>
          </label>
          <button type="button" onClick={() => setShowTerms(true)} aria-haspopup="dialog" className="shrink-0 text-sm font-semibold text-primary underline underline-offset-2" data-testid="sp-terms-toggle">
            {t('sp.terms_read', 'Read')}
          </button>
        </div>
        {termsError && <p role="alert" className="mt-1 text-[13px] text-destructive" data-testid="sp-terms-error">{t('sp.terms_needed', 'Please accept the subscription terms to continue.')}</p>}

        <button type="button" data-testid="sp-cta" onClick={pay} disabled={busy} className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-3 text-base font-bold text-primary-foreground shadow-md transition hover:opacity-95 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-70">
          {busy ? (<><Loader2 className="size-4 animate-spin" aria-hidden="true" /> {t('lp.card.redirecting', 'Taking you to secure payment…')}</>) : t('sp.pay', 'Pay {total}').replace('{total}', eur(offer.total_cents))}
        </button>
        {checkoutError && <p role="alert" className="mt-2 text-center text-[13px] text-destructive">{checkoutError}</p>}
        <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-xs text-neutral-500"><Lock className="size-3.5" aria-hidden="true" />{t('sp.secure', 'Secure payment via Mollie.')}</p>
        <p className="mt-1 text-center text-xs leading-snug text-neutral-500" data-testid="sp-renewal">{t('sp.renewal', '12 months from the day your page goes live. Renews automatically at your rate. Cancel any time before renewal.')}</p>
        {!payoutComplete && (
          <Link href="/business/activation/payout-details" className="mt-2 flex items-center justify-center gap-1 text-center text-[13px] font-semibold text-primary hover:underline">
            {t('sp.payout_first', 'Add your payout details first')} <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        )}
      </motion.section>

      <motion.section variants={fadeUp} className="rounded-2xl bg-red-50/60 p-4" data-testid="sp-included">
        <ul className="grid gap-1.5 sm:grid-cols-3">
          {bullets.map((k) => (
            <li key={k} className="flex items-center gap-2 text-sm text-neutral-800"><Check className="size-4 shrink-0 text-primary" strokeWidth={3} aria-hidden="true" />{t(k, bulletFallback[k])}</li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-neutral-700"><span className="font-bold text-neutral-950">{t('sp.loyal_title', 'Your loyalty is rewarded.')}</span> {fill(t('sp.loyal_body', 'Stay with us and enjoy {N} months free every year.'))}</p>
      </motion.section>

      <OfferTermsSheet open={showTerms} onOpenChange={setShowTerms} fill={fill}
        onAccept={() => { setAccepted(true); setTermsError(false); setShowTerms(false); }} />

      <motion.div variants={fadeUp} className="space-y-3"><OnboardingGiftSummary gift={gift} status="approved" /><StorePreviewCta /></motion.div>
      <motion.div variants={fadeUp}><MollieConnectCard /></motion.div>

      <motion.section variants={fadeUp} className="space-y-1 border-t border-neutral-200 pt-4">
        <h2 className={`${display.className} text-[22px] font-[900] tracking-[-0.03em] text-neutral-950`}>{t('w05.payment.next_title', 'What happens next?')}</h2>
        <p className="text-sm text-neutral-600">{t('w05.payment.next_body', 'We will activate your page and let you know when it is live. You can then share your sales link and QR code.')}</p>
      </motion.section>

      <motion.div variants={fadeUp}><OnboardingSupportLine /></motion.div>
    </motion.div>
  );
}
