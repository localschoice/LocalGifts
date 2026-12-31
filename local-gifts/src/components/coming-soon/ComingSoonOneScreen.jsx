'use client';

/**
 * Coming Soon phase 1 (client release instruction 12 Dec 2026): the one-screen Coming Soon page, the only public Coming Soon for now.
 * The full page (ComingSoonPage) stays ready as phase 2; the route chooses between them (src/app/(customer)/coming-soon/page.js).
 *
 * Mobile mockup order: logo | tagline + NL/EN, location label, headline, description, email + first name, "Houd mij op de hoogte",
 * "Voor ondernemers" directly below it, three benefits, localgifts.nl. The consent checkbox and privacy link of the existing sign-up stay
 * (not drawn in the mockup, kept on the client's instruction); the supporting line sits under the two buttons. Copy: website.cs1.*.
 *
 * Vertical gaps and the headline size scale with the viewport height (vh clamps) so the page fits one phone screen.
 * Background: COMING_SOON_PHOTO below (for now the existing Haarlem evening photo; the client's own photo replaces it).
 *
 * Contact rows (client brief 31 Dec 2026, mandatory): a thin line below the benefits, then email + phone and, smaller, address +
 * website, aligned with the form edges and wrapping only when needed. Values from Admin (`contact`, same setting as the Selected
 * emails). The website is in these rows now, so the separate "localgifts.nl" label at the bottom was dropped.
 */
import { useEffect, useId } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AlertCircle, ArrowRight, Check, Gift, Heart, Leaf, Loader2, Mail, Phone, Store, User } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';
import { Title } from '@/components/website/siteUi';
import { CONSUMER_LOGO } from '@/lib/brandAssets';
import { DEFAULT_SITE_CONTACT, telHref, websiteHref, websiteLabel } from '@/lib/siteContact';
import { useEarlyAccessSignup } from './useEarlyAccessSignup';

// Until the client supplies the clean Coming Soon photo: the existing Haarlem evening photo (also used by the full Coming Soon page).
export const COMING_SOON_PHOTO = '/home/hero-haarlem.jpg';
// Same target as the full Coming Soon page: on localgifts.nl the proxy sends /business to the Business page on business.localgifts.nl.
const BUSINESS_HREF = '/business';

const FIELD = 'h-[clamp(42px,5.7vh,50px)] w-full rounded-xl border-0 bg-[#f7f1e6] pl-12 pr-4 text-[16px] text-neutral-900 placeholder:text-neutral-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const BUTTON = 'flex h-[clamp(44px,5.9vh,52px)] w-full items-center justify-center gap-2 rounded-xl px-5 text-[16px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-900 active:scale-[0.99]';

function ContactRows({ contact }) {
  const c = contact || DEFAULT_SITE_CONTACT;
  return (
    <address className="mt-[clamp(12px,2vh,22px)] border-t border-white/30 pt-[clamp(10px,1.6vh,16px)] not-italic" data-testid="cs1-contact">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[clamp(14px,1.9vh,16px)] font-semibold">
        <a href={`mailto:${c.email}`} className="inline-flex items-center gap-2 hover:underline" data-testid="cs1-contact-email">
          <Mail className="size-[18px] shrink-0" strokeWidth={1.7} aria-hidden="true" />{c.email}
        </a>
        <a href={telHref(c.phone)} className="inline-flex items-center gap-2 whitespace-nowrap hover:underline" data-testid="cs1-contact-phone">
          <Phone className="size-[18px] shrink-0" strokeWidth={1.7} aria-hidden="true" />{c.phone}
        </a>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 text-[12.5px] text-white/85 sm:text-[13px]">
        <span data-testid="cs1-contact-address">{c.address}</span>
        <a href={websiteHref(c.website)} className="whitespace-nowrap hover:underline" data-testid="cs1-contact-website">{websiteLabel(c.website)}</a>
      </div>
    </address>
  );
}

function Field({ id, icon: Icon, label, ...input }) {
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">{label}</label>
      <Icon className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-neutral-700" strokeWidth={1.7} aria-hidden="true" />
      <input id={id} placeholder={label} className={FIELD} {...input} />
    </div>
  );
}

// showBusinessButton: Admin switch "Show the business button" (client, 28 Dec 2026), off by default. Off removes the button and its gap.
export function ComingSoonOneScreen({ showBusinessButton = false, contact = DEFAULT_SITE_CONTACT }) {
  const { t, locale } = useLocalization();
  const uid = useId();
  const { email, setEmail, firstName, setFirstName, consent, setConsent, trap, setTrap, state, emailSent, error, submit } = useEarlyAccessSignup();
  const c = (n) => t(`website.cs1.${n}`);
  const finished = state === 'done' || state === 'already';

  // The root layout cannot know the visitor's language, so the document language follows it here (as SiteHeader does).
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  const benefits = [[Gift, 'benefit_1'], [Heart, 'benefit_2'], [Leaf, 'benefit_3']];

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-x-hidden bg-[#060914] text-white" data-testid="coming-soon-one-screen">
      {/* Photo: full-bleed on phones and tablets, the right-hand panel on wide screens. */}
      <div className="absolute inset-y-0 right-0 -z-20 w-full lg:w-[46%]" aria-hidden="true">
        <Image src={COMING_SOON_PHOTO} alt="" fill priority sizes="(min-width: 1024px) 46vw, 100vw" className="object-cover object-[68%_center]" data-testid="cs1-photo" />
        <div className="absolute inset-0 hidden bg-gradient-to-r from-[#060914] from-10% via-[#060914]/80 via-45% to-transparent to-80% lg:block" />
      </div>
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/65 via-black/30 to-transparent lg:hidden" aria-hidden="true" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-black/45 via-transparent to-black/75" aria-hidden="true" />

      <header className="mx-auto flex w-full max-w-6xl items-start justify-between gap-3 px-5 pt-[max(14px,env(safe-area-inset-top))] sm:items-center sm:px-8 sm:pt-6">
        <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
          <Image src={CONSUMER_LOGO.dark} alt="LocalGifts" width={1400} height={Math.round(1400 * CONSUMER_LOGO.ratio)} priority data-testid="cs1-logo" className="h-auto w-[clamp(104px,29vw,150px)] sm:w-[150px]" />
          <span className="hidden h-7 w-px bg-white/60 sm:block" aria-hidden="true" />
          <p className="whitespace-nowrap text-[9.5px] font-semibold tracking-[0.2em] text-white/90 sm:text-[11px]" data-testid="cs1-tagline">{c('tagline')}</p>
        </div>
        <CustomerLanguageToggle className="shrink-0 bg-white/15 p-1 text-[13px] ring-1 ring-white/25 backdrop-blur-sm [&_button]:px-3 [&_button[aria-pressed=false]]:text-white/85 [&_button[aria-pressed=true]]:bg-white [&_button[aria-pressed=true]]:text-neutral-900" />
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 sm:px-8 lg:justify-center">
        <div className="flex w-full max-w-[30rem] flex-1 flex-col lg:max-w-[33rem] lg:flex-none">
          <p className="mt-[clamp(14px,3.4vh,40px)] text-[11px] font-semibold tracking-[0.15em] min-[400px]:tracking-[0.2em] sm:text-xs" data-testid="cs1-location">
            {c('location_lead')} <span className="whitespace-nowrap border-b-2 border-primary pb-1">{c('location_place')}</span>
          </p>
          <Title as="h1" text={c('headline')} className="mt-[clamp(10px,2.2vh,24px)] text-[clamp(28px,min(10vw,5.1vh),46px)] leading-[1.03] [text-shadow:0_2px_14px_rgba(0,0,0,0.45)] lg:text-[clamp(44px,5.4vh,60px)]" />
          <p className="mt-[clamp(8px,1.6vh,18px)] text-[clamp(14px,1.95vh,17px)] leading-snug text-white/95 [text-shadow:0_1px_10px_rgba(0,0,0,0.7)]">{c('description')}</p>

          <div className="mt-[clamp(12px,2.6vh,30px)] space-y-[clamp(6px,1vh,10px)]">
            {finished ? (
              <div role="status" data-testid={state === 'done' ? 'early-access-success' : 'early-access-already'} className="flex items-start gap-2.5 rounded-xl border border-white/25 bg-black/55 px-4 py-3.5 backdrop-blur-sm">
                <Check className="mt-0.5 size-4 shrink-0 text-emerald-400" strokeWidth={2.5} aria-hidden="true" />
                <div className="text-[15px] font-semibold leading-snug">
                  <p>{state === 'done' ? c('success') : t('cs.form.already', "You're already on the list!")}</p>
                  {emailSent && <p data-testid="early-access-email-sent" className="mt-1 text-sm font-normal text-white/85">{t('cs.form.ok_sent', "We've sent you a confirmation email.")}</p>}
                </div>
              </div>
            ) : (
              <form onSubmit={submit} noValidate className="space-y-[clamp(6px,1vh,10px)]" data-testid="early-access-form">
                <Field id={`${uid}-email`} icon={Mail} label={c('email')} type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!error} />
                <Field id={`${uid}-name`} icon={User} label={c('first_name')} type="text" autoComplete="given-name" maxLength={80} value={firstName} onChange={(e) => setFirstName(e.target.value)} />

                {/* honeypot - real people never see or fill this */}
                <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                  <label>Website <input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 py-0.5 text-[12.5px] leading-snug text-white/90">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="early-access-consent" className="mt-px size-[18px] shrink-0 rounded accent-[var(--color-primary,#d30014)]" />
                  <span>{c('consent')} <Link href="/profile/privacy-policy" target="_blank" className="underline underline-offset-2" data-testid="cs1-privacy">{c('privacy')}</Link>.</span>
                </label>

                {error && (
                  <p role="alert" data-testid="early-access-error" className="flex items-center gap-1.5 text-[13px] text-amber-200">
                    <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />{error}
                  </p>
                )}

                <button type="submit" disabled={state === 'sending'} data-testid="cs1-submit" className={`${BUTTON} bg-primary text-primary-foreground shadow-lg shadow-black/30 hover:opacity-95 disabled:opacity-70`}>
                  {state === 'sending'
                    ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" /> {t('cs.form.sending', 'One moment…')}</>
                    : <>{c('cta')} <ArrowRight className="size-5" aria-hidden="true" /></>}
                </button>
              </form>
            )}

            {showBusinessButton && (
              <Link href={BUSINESS_HREF} data-testid="cs1-business" className={`${BUTTON} border-2 border-white/90 bg-black/20 text-white backdrop-blur-[2px] hover:bg-white/10`}>
                <Store className="size-5" strokeWidth={1.8} aria-hidden="true" /> {c('business')} <ArrowRight className="size-5" aria-hidden="true" />
              </Link>
            )}
            {/* After signing up the success message already says this. */}
            {!finished && <p className="pt-0.5 text-center text-[13px] leading-snug text-white/85" data-testid="cs1-supporting">{c('supporting')}</p>}
          </div>

          <div className="mt-auto pt-[clamp(14px,2.6vh,28px)] lg:mt-[clamp(24px,4vh,44px)] lg:pt-0">
          <ul className="grid grid-cols-3" data-testid="cs1-benefits">
            {benefits.map(([Icon, key], i) => (
              <li key={key} className={`flex flex-col items-center px-1.5 text-center ${i ? 'border-l border-white/25' : ''}`}>
                <Icon className="size-[clamp(22px,3vh,28px)] text-primary" strokeWidth={1.6} aria-hidden="true" />
                <span className="mt-1.5 text-balance text-[12.5px] font-medium leading-tight sm:text-[13.5px]">{c(key)}</span>
              </li>
            ))}
          </ul>
          <ContactRows contact={contact} />
          </div>
        </div>
      </main>

      <div className="pb-[max(14px,env(safe-area-inset-bottom))] lg:pb-8" aria-hidden="true" />
    </div>
  );
}
