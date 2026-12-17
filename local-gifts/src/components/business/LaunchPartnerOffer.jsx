'use client';

/**
 * W05 S10: the payment screen at main stage 5, the latest payment design (it replaces Review #44's Launch Partner layout), shown to an
 * admin-approved business before it pays (onboarding_status = approved_awaiting_payment). All copy is the supplied `payment.*` keys.
 *
 * It does NOT add a second signup/payment system: the CTA goes to the existing plan page (-> Mollie) - or, when payout
 * details are still missing, to the existing payout-details step first. Paying only ever leads to "Paid, awaiting
 * activation" - the business goes live only when Admin confirms Go Live.
 *
 * `isLaunch` is false for a business that already had a (lapsed) subscription: the Launch Partner rate is a first-time
 * founding rate, so those see the plain annual plan at the price that actually applies instead of a promise we cannot keep.
 */
import { formatOfferEuro } from './SelectedPartnerOffer';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Inter_Tight } from 'next/font/google';
import { motion } from 'motion/react';
import { ArrowRight, Check, CreditCard, Gift, Loader2, Percent, QrCode, Ticket, Users } from 'lucide-react';
import { OnboardingGiftSummary, OnboardingSupportLine } from './OnboardingGiftSummary';
import { StorePreviewCta } from './StorePreviewCta';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { LG_SUBSCRIPTION_PLAN } from '@/lib/constants/subscription';
import { useSelectPlan } from '@/hooks/useSubscription';
import { useMollieStatus } from '@/hooks/useMollieConnect';
import { MollieConnectCard } from './MollieConnectCard';

// The approved mock uses a very heavy, tightly set sans for the headline and price; the app's own weights stop at 600, so this
// page loads its own display weight (800/900).
const display = Inter_Tight({ subsets: ['latin'], weight: ['800', '900'], display: 'swap' });

const BENEFITS = [
  { icon: Users, key: 'business_page', title: 'Your own business page', body: 'With your sales link and QR code.' },
  { icon: Gift, key: 'unlimited', title: 'Unlimited Gifts', body: 'Create and manage your Gifts.' },
  { icon: Ticket, key: 'terms', title: 'Your offers. Your terms.', body: 'You choose the amount, the offer and the terms.' },
  { icon: QrCode, key: 'redeem', title: 'Easy redemption', body: 'Via QR code or gift code in your Business Center.' },
];

const fadeUp = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.35, ease: 'easeOut' } },
};

// `onLeaving(true|false)`: lets the parent swap the whole page to "Redirecting to checkout" the moment checkout starts, so a freshly
// created payment never flashes as "not finished" on the way to Mollie.
/** Client decision (17 Dec 2026): the annual rate is excl. VAT; the business pays it + 21% VAT (EUR 99 -> EUR 119.79). */
const grossCents = (net) => net + Math.round((net * 2100) / 10000);

export function LaunchPartnerOffer({ priceCents, isLaunch, payoutComplete, onLeaving, gift }) {
  const { t, locale } = useBusinessLocalization();
  const price = `€${(priceCents / 100).toFixed(0)}`;
  const ctaHref = '/business/activation/payout-details';
  const selectPlan = useSelectPlan();
  // Mollie Connect: after the switch-over date the business's own Mollie account receives the money, so the old
  // "paid after the sale" (LocalGifts payout) line no longer applies.
  const { data: mollie } = useMollieStatus();
  const viaMollie = !!mollie?.switch_active;
  const [checkoutError, setCheckoutError] = useState(null);
  // Keeps the button in its "taking you to payment" state until the browser has actually left for Mollie (and resets if the
  // browser's Back button restores this page frozen mid-redirect).
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const onShow = (e) => { if (e.persisted) setLeaving(false); };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  // The Launch Partner button goes straight to the existing Mollie checkout (the same call the plan page makes); the
  // plan page stays as the place Mollie returns to and as the fallback for a business that is not on the launch rate.
  async function startLaunchCheckout() {
    setCheckoutError(null);
    setLeaving(true);
    onLeaving?.(true);
    try {
      const { checkoutUrl } = await selectPlan.mutateAsync(LG_SUBSCRIPTION_PLAN.DAY_ONE);
      window.location.href = checkoutUrl;
    } catch (err) {
      setLeaving(false);
      onLeaving?.(false);
      setCheckoutError(err.response?.data?.error === 'already_active'
        ? t('lp.card.alreadyActive', 'This business already has an active subscription.')
        : t('lp.card.error', 'Could not start checkout. Please try again.'));
    }
  }

  const hero = t('w05.payment.hero', 'Your business. Their next gift.');
  const heroBreak = hero.indexOf('. ') + 1;
  const heroAccentFrom = hero.lastIndexOf(' ') + 1;
  const benefitsTitle = t('w05.payment.benefits_title', 'Everything you need to sell your Gifts.');

  return (
    <motion.div initial="hidden" animate="visible" transition={{ staggerChildren: 0.07 }} className="flex w-full flex-col gap-4 sm:gap-5" data-testid="launch-partner">
      <motion.p variants={fadeUp} className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-800">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"><Check className="size-3" strokeWidth={3.5} aria-hidden="true" /></span>
        {t('w05.payout.approved', 'Your business and first Gift have been approved')}
      </motion.p>

      <motion.div variants={fadeUp} className="space-y-2">
        <h1 className={`${display.className} text-[34px] font-[900] leading-[0.98] tracking-[-0.04em] text-neutral-950 sm:text-[52px]`}>
          {hero.slice(0, heroBreak)}<br />{hero.slice(heroBreak + 1, heroAccentFrom)}<span className="text-primary">{hero.slice(heroAccentFrom)}</span>
        </h1>
        <p className="text-base leading-snug text-neutral-700 sm:text-lg">{t('w05.payment.intro', 'Let customers give your products, services and experiences as gifts.')}</p>
      </motion.div>

      <motion.section variants={fadeUp} data-testid="lp-card" className="rounded-2xl bg-white p-4 shadow-md ring-1 ring-black/5 sm:p-5">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">{isLaunch ? t('w05.payment.price_label', 'ONE FIXED ANNUAL RATE') : t('sp.standard', 'Standard')}</p>
        <p className="mt-0.5 flex items-baseline gap-2">
          <span className={`${display.className} text-[52px] font-[900] leading-[0.95] sm:text-[68px] tracking-[-0.05em] text-neutral-950`} data-testid="lp-price">{price}</span>
          <span className="text-xl text-neutral-500">{t('w05.payment.period', '/ year')}</span>
        </p>
        <p className="text-sm text-neutral-500">{t('w05.payment.vat', 'Excl. VAT')} · <span className="font-semibold text-neutral-800" data-testid="lp-total">{t('sp.incl_total', '{total} incl. 21% VAT').replace('{total}', formatOfferEuro(grossCents(priceCents), locale))}</span></p>
        {isLaunch || payoutComplete ? (
          <button type="button" data-testid="lp-cta" onClick={startLaunchCheckout} disabled={selectPlan.isPending || leaving} className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-md transition hover:opacity-95 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-70">
            {selectPlan.isPending || leaving ? (<><Loader2 className="size-4 animate-spin" aria-hidden="true" /> {t('lp.card.redirecting', 'Taking you to secure payment…')}</>) : t('sp.pay', 'Pay {total}').replace('{total}', formatOfferEuro(grossCents(priceCents), locale))}
          </button>
        ) : (
          <Link href={ctaHref} data-testid="lp-cta" className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-md transition hover:opacity-95 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
            {t('w05.payment.submit', 'Continue to payment')} <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        )}
        {isLaunch && <p className="mt-2.5 text-center text-[13px] text-neutral-600">{t('w05.payment.rate_note', 'Keep this annual rate for as long as your subscription stays active.')}</p>}
        {checkoutError && <p role="alert" className="mt-2.5 text-center text-[13px] text-destructive">{checkoutError}</p>}
        <p className="mt-2.5 text-center text-[13px] text-neutral-500">
          {payoutComplete ? t('w05.payment.after_payment', 'After payment, we will confirm when your page is live.') : t('lp.card.payoutFirst', 'First add your payout details, then pay.')}
        </p>
      </motion.section>

      <motion.div variants={fadeUp} className="space-y-3"><OnboardingGiftSummary gift={gift} status="approved" /><StorePreviewCta /></motion.div>

      <motion.section variants={fadeUp} className="space-y-2.5">
        <h2 className={`${display.className} text-[24px] font-[900] leading-[1.05] tracking-[-0.03em] text-neutral-950`}>{benefitsTitle}</h2>
        <ul className="space-y-2">
          {BENEFITS.map(({ icon: Icon, key, title, body }) => (
            <li key={key} className="flex items-center gap-3 rounded-xl bg-background px-3 py-2.5 ring-1 ring-black/5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-red-50"><Icon className="size-5 text-primary" strokeWidth={1.6} aria-hidden="true" /></span>
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight text-neutral-950">{t(`w05.payment.${key}_title`, title)}</p>
                <p className="text-xs leading-snug text-neutral-500">{t(`w05.payment.${key}_body`, body)}</p>
              </div>
            </li>
          ))}
        </ul>
      </motion.section>

      <motion.section variants={fadeUp} className="space-y-2 rounded-xl bg-red-50/70 p-3 text-sm">
        <p className="flex items-center gap-3 text-neutral-800"><Percent className="size-5 shrink-0 text-primary" strokeWidth={1.6} aria-hidden="true" />{t('w05.payment.fees', '0% sales commission · Only Mollie’s standard transaction fees apply.')}</p>
        <div className="flex items-center gap-3 border-t border-red-100 pt-2">
          <CreditCard className="size-5 shrink-0 text-primary" strokeWidth={1.6} aria-hidden="true" />
          <div>
            <p className="font-bold text-neutral-950">{viaMollie ? t('mc.payout.title', 'Paid via your own Mollie account') : t('w05.payout.after_sale', 'Get paid after the sale')}</p>
            <p className="text-xs text-neutral-600">{viaMollie ? t('mc.payout.body', 'Mollie pays your sales into your bank account.') : t('w05.payout.no_wait', 'No need to wait for redemption.')}</p>
          </div>
        </div>
      </motion.section>

      <motion.div variants={fadeUp}><MollieConnectCard /></motion.div>



      <motion.section variants={fadeUp} className="space-y-1 border-t border-neutral-200 pt-4">
        <h2 className={`${display.className} text-[22px] font-[900] tracking-[-0.03em] text-neutral-950`}>{t('w05.payment.next_title', 'What happens next?')}</h2>
        <p className="text-sm text-neutral-600">{t('w05.payment.next_body', 'We will activate your page and let you know when it is live. You can then share your sales link and QR code.')}</p>
      </motion.section>

      <motion.div variants={fadeUp}><OnboardingSupportLine /></motion.div>
    </motion.div>
  );
}
