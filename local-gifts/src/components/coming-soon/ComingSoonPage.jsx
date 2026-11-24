'use client';

/**
 * Coming Soon (W04, mockup 05_Coming_Soon). Public while the website is PRE_LAUNCH; once LIVE the route redirects to the consumer
 * homepage. Sections in the mockup's order: Hero + notification sign-up, Gift collection, Local discoveries (+ suggest a local
 * favourite), For businesses, closing section, footer. All wording is the handoff's website.coming_soon.* copy.
 *
 * No fake businesses, prices, Gift pages or purchasing anywhere.
 */
import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Check, Gift, Heart, Leaf, Link2, Lock, Settings, Ticket, Users } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { hand, serif } from '@/components/website/fonts';
import { SiteFooter } from '@/components/website/SiteFooter';
import { SiteHeader } from '@/components/website/SiteHeader';
import { ArrowLink, ChalkPhoto, Eyebrow, Price, SignUpButton, Title } from '@/components/website/siteUi';
import { EarlyAccessForm } from './EarlyAccessForm';
import { LocalTipDialog } from './LocalTipDialog';

const COLLAGE = ['/coming-soon/card-dinner.jpg', '/website/demo-bouquet.jpg', '/coming-soon/card-local.jpg'];
// Client review 28-10 #3: the closing call to action goes into customer onboarding.
const CUSTOMER_ONBOARDING_HREF = '/sign-up?type=customer';

export function ComingSoonPage() {
  const { t } = useLocalization();
  const [tipOpen, setTipOpen] = useState(false);
  const c = (n) => t(`website.coming_soon.${n}`);

  // Website correction 02 (client, 06 Nov 2026): four cards again. Cards 3 and 4 are the original First Collection cards (same images,
  // titles and launch places as before W04 cut them to two); their titles keep their original cs.col.* keys.
  const cards = [
    [c('018'), c('019'), '/coming-soon/card-dinner.jpg'],
    [c('020'), c('021'), '/coming-soon/card-moment.jpg'],
    [t('cs.col.c3', 'Something Unique, Local'), 'Haarlem', '/coming-soon/card-local.jpg'],
    [t('cs.col.c4', 'An Experience Together'), 'Bloemendaal aan Zee', '/coming-soon/card-together.jpg'],
  ];
  const benefits = [[Leaf, '026', '027'], [Gift, '028', '029'], [Users, '030', '031'], [Heart, '032', '033']];
  const features = [[Gift, '041', '042'], [Settings, '043', '044'], [Link2, '045', '046'], [Ticket, '047', '048']];

  return (
    <div className="min-h-dvh bg-white text-neutral-900" data-testid="coming-soon-page">
      {/* 1 - Hero */}
      <section className="relative isolate overflow-hidden bg-neutral-950 text-white">
        <Image src="/home/hero-haarlem.jpg" alt="" fill priority sizes="100vw" className="-z-20 object-cover object-[66%_center] lg:object-center" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/45 to-black/5 lg:from-black/75 lg:via-black/35" aria-hidden="true" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/70 via-transparent to-transparent" aria-hidden="true" />
        <SiteHeader tone="dark" />

        <div className="mx-auto max-w-5xl px-5 pb-10 pt-8 sm:px-8 sm:pb-16 sm:pt-14">
          <p className="text-xs font-semibold uppercase tracking-[0.22em]">{c('001')}</p>
          <Title as="h1" text={c('002')} className="mt-4 max-w-2xl text-[42px] sm:text-6xl" />
          <p className="mt-4 max-w-xl text-[17px] leading-snug text-white/95 sm:text-lg">{c('003')}</p>
          <div id="early-access" className="relative mt-6 scroll-mt-24"><EarlyAccessForm /></div>
          <ArrowLink href="/business" className="mt-6 text-white">{c('014')}</ArrowLink>
        </div>
      </section>

      {/* 2 - Gift collection */}
      <section className="mx-auto max-w-5xl px-5 py-12 sm:px-8 sm:py-16">
        <Eyebrow>{c('015')}</Eyebrow>
        <Title text={c('016')} className="mt-3 text-[36px] sm:text-5xl" />
        <p className="mt-3 max-w-xl text-[16px] text-neutral-600">{c('017')}</p>
        <ul className="mt-6 grid grid-cols-2 gap-2.5 sm:gap-5 lg:grid-cols-4" data-testid="cs-cards">
          {cards.map(([title, place, src]) => (
            <li key={src} className="relative aspect-[5/8] overflow-hidden rounded-2xl bg-neutral-200 sm:aspect-[4/3] lg:aspect-[3/4]">
              <Image src={src} alt="" fill sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 48vw" loading="lazy" className="object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" aria-hidden="true" />
              <span className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full bg-black/70 text-white"><Lock className="size-4" aria-hidden="true" /></span>
              <div className="absolute inset-x-0 bottom-0 p-3.5 text-white sm:p-5">
                <p className="text-[19px] font-medium leading-tight sm:text-2xl">{title}</p>
                <p data-testid="cs-card-location" className="mt-2 border-b-2 border-primary pb-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/85">{place}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* 3 - Local discoveries */}
      <section className="mx-auto grid max-w-5xl items-center gap-8 px-5 pb-12 sm:px-8 lg:grid-cols-2">
        <div>
          <Eyebrow>{c('022')}</Eyebrow>
          <Title text={c('023')} className="mt-3 text-[36px] sm:text-5xl" />
          <p className="mt-4 text-[16px] leading-relaxed text-neutral-600">{c('024')}</p>
          <button type="button" onClick={() => setTipOpen(true)} data-testid="tip-open" className="mt-6 inline-flex h-12 items-center gap-2 rounded-lg border-2 border-neutral-900 px-5 text-[15px] font-semibold transition hover:bg-neutral-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
            {c('025')} <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="relative mx-auto w-full max-w-md pb-10">
          <div className="grid grid-cols-3 gap-2">
            {COLLAGE.map((src, i) => (
              <span key={src} className={`relative block aspect-[3/5] overflow-hidden rounded-xl ${i === 1 ? '-translate-y-2' : ''}`}>
                <Image src={src} alt="" fill sizes="160px" loading="lazy" className="object-cover" />
              </span>
            ))}
          </div>
          <p className={`${hand.className} absolute bottom-0 right-3 max-w-[58%] -rotate-6 rounded-md bg-[#fbf3e8] px-5 py-4 text-[24px] leading-[1.1] text-neutral-900 shadow-lg`}>{c('058')}</p>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 pb-10 sm:px-8">
        <ul className="grid grid-cols-2 gap-x-4 gap-y-7 lg:grid-cols-4">
          {benefits.map(([Icon, title, text]) => (
            <li key={title} className="text-center">
              <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/10"><Icon className="size-7 text-primary" strokeWidth={1.6} aria-hidden="true" /></span>
              <h3 className="mt-3 text-[15px] font-semibold">{c(title)}</h3>
              <p className="mx-auto mt-1 max-w-[15rem] text-[13px] leading-snug text-neutral-500">{c(text)}</p>
            </li>
          ))}
        </ul>
      </section>

      <ChalkPhoto src="/home/hero-haarlem.jpg" text={c('059')} className="mx-auto h-72 max-w-5xl sm:h-96 lg:rounded-2xl" sizes="(min-width: 1024px) 1024px, 100vw" />

      {/* 4 - For businesses */}
      <section className="mt-10 bg-neutral-950 text-white" data-testid="cs-business">
        <div className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-14">
          <Eyebrow>{c('034')}</Eyebrow>
          <Title text={c('035')} className="mt-3 text-[34px] sm:text-5xl" />
          <p className="mt-3 max-w-lg text-[16px] leading-snug text-white/90">{c('036')}</p>

          <div className="mt-5 border-l-[3px] border-primary pl-3.5 text-[15px] leading-snug">
            <p className="font-semibold">{c('037')}</p>
            <p className="mt-1.5 font-semibold">{c('038')}</p>
            {/* Website correction 03 (client, 06 Nov 2026): no provider-fee sentence here. */}
            <p className="mt-2.5 font-semibold">{c('039')}</p>
            <p className="mt-1 text-white/85">{c('040')}</p>
          </div>

          <ul className="mt-6 grid grid-cols-2 gap-x-5 gap-y-6 border-t border-white/20 pt-6 lg:grid-cols-4">
            {features.map(([Icon, title, text]) => (
              <li key={title}>
                <Icon className="size-7" strokeWidth={1.5} aria-hidden="true" />
                <p className="mt-2 text-[15px] font-semibold leading-tight">{c(title)}</p>
                <p className="mt-1 text-[13px] leading-snug text-white/80">{c(text)}</p>
              </li>
            ))}
          </ul>

          <div className="mt-6 max-w-md border-t border-white/20 pt-5">
            <Eyebrow>{c('049')}</Eyebrow>
            <div className="mt-2"><Price text={c('050')} amountClass="text-[56px]" perClass={`${serif.className} text-[40px] font-bold`} vatClass="text-[15px] text-white/90" /></div>
            <SignUpButton label={c('051')} className="mt-4 focus-visible:ring-white" testId="business-cta" />
            <p className="mt-3 text-sm text-white/90">{c('052')}</p>
            <p className="mt-1 text-sm text-white/90">{c('053')}</p>
            <ArrowLink href="/business" className="mt-3 text-white">{c('054')}</ArrowLink>
          </div>
        </div>
      </section>

      {/* 5 - Closing section */}
      <section className="relative isolate overflow-hidden bg-neutral-950 px-5 py-14 text-white sm:px-8 sm:py-20">
        <Image src="/coming-soon/card-dinner.jpg" alt="" fill sizes="100vw" loading="lazy" className="-z-20 object-cover" />
        <div className="absolute inset-0 -z-10 bg-black/60" aria-hidden="true" />
        <div className="mx-auto max-w-5xl">
          <Title text={c('055')} className="max-w-2xl text-[38px] sm:text-5xl" />
          <p className="mt-3 max-w-lg text-[17px] text-white/95">{c('056')}</p>
          <Link href={CUSTOMER_ONBOARDING_HREF} data-testid="final-cta" className="mt-6 flex h-12 w-full max-w-md items-center justify-center gap-2 rounded-lg bg-primary px-6 text-[15px] font-semibold text-primary-foreground transition hover:opacity-95">
            {c('057')} <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      <SiteFooter />
      <LocalTipDialog open={tipOpen} onClose={() => setTipOpen(false)} />
    </div>
  );
}
