'use client';

/**
 * The Business Sales Page: "/" while the website is PRE_LAUNCH, and permanently at /business (W04, mockup 01_Home).
 *
 * Sections in the mockup's order: Hero (price + sign-up) -> Benefits -> Example (Value / Offer) -> How it works (3 steps + Buy /
 * Receive / Redeem phones) -> Annual subscription -> FAQ -> lower links -> footer. All wording is the handoff's website.home.* copy.
 * Sign-up goes straight to business onboarding.
 *
 * Website correction 01 (client, 06 Nov 2026): the "Payment provider fees are separate from this subscription" sentence
 * (shared.provider_fees) is removed from this page everywhere - benefits, the EUR 99/year panel and the FAQ. Businesses pay no
 * payment-provider fees (client rule: LocalGifts covers the first EUR 0.50 per transaction, a buyer pays only any excess). Do not add it back.
 */
import Image from 'next/image';
import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Check, CreditCard, Gift, MessageCircle, Percent, Plus, Ticket, Users } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { DemoPhone } from '@/components/website/DemoPhone';
import { SiteFooter } from '@/components/website/SiteFooter';
import { SiteHeader } from '@/components/website/SiteHeader';
import { useGiftsLink } from '@/components/website/WebsitePhaseProvider';
import { ActionCard, ArrowLink, Eyebrow, Price, SignUpButton, Title } from '@/components/website/siteUi';

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } },
};
const REVEAL = { once: true, margin: '-60px' };

function Section({ className = '', children, id }) {
  return (
    <motion.section id={id} variants={fadeUp} initial="hidden" whileInView="visible" viewport={REVEAL} className={`mx-auto w-full max-w-5xl scroll-mt-6 px-5 py-10 sm:px-8 sm:py-14 ${className}`}>
      {children}
    </motion.section>
  );
}

function FaqItem({ q, a }) {
  return (
    <details className="group border-b border-neutral-200" data-testid="biz-faq-item">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3 text-[15px] text-neutral-800 [&::-webkit-details-marker]:hidden">
        {q}
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10"><Plus className="size-3.5 text-primary transition-transform group-open:rotate-45" strokeWidth={3} aria-hidden="true" /></span>
      </summary>
      <div className="pb-4 text-[14px] leading-relaxed text-neutral-600">
        <p>{a}</p>
      </div>
    </details>
  );
}

export function BusinessLandingPage() {
  const { t } = useLocalization();
  const { live, href: giftsHref } = useGiftsLink();
  const [giftKind, setGiftKind] = useState('value');
  const h = (n) => t(`website.home.${n}`);

  const benefits = [
    [Users, '011', '012', false],
    [Ticket, '013', '014', false],
    [Percent, '015', '016', true],
  ];
  const steps = [['025', '026'], ['027', '028'], ['029', '030']];
  // Business demo update (30 Nov 2026): one example Gift (Lunchplek's Surprise) through Select -> Redeem -> Confirmation.
  const screens = [['032', 'surprise'], ['033', 'redeem'], ['034', 'redeemed']];
  const included = ['038', '039', '040', '041'];
  const faq = [['049', '050'], ['051', '052', true], ['053', '054'], ['055', '056'], ['057', '058'], ['059', '060']];
  const [questionTitle, questionAction] = h('061').split(' — ');
  const [giftTitle, giftAction] = h('062').split(' — ');

  return (
    <div className="min-h-dvh bg-white text-neutral-900" data-testid="business-landing">
      {/* 1 - Hero */}
      <section className="relative isolate overflow-hidden bg-neutral-950 text-white">
        <Image src="/business-home/hero-bokeh.jpg" alt="" fill priority sizes="100vw" className="-z-20 object-cover" unoptimized />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-black/30 via-black/60 to-black/90" aria-hidden="true" />
        <SiteHeader tone="dark" />

        <div className="mx-auto max-w-5xl px-5 pb-8 pt-24 sm:px-8 sm:pb-14 sm:pt-32 lg:pt-36">
          <Eyebrow>{h('001')}</Eyebrow>
          <Title as="h1" text={h('002')} className="mt-3 max-w-2xl text-[46px] sm:text-6xl lg:text-[72px]" data-testid="biz-headline" />
          <p className="mt-5 max-w-xl text-lg leading-snug text-white/95">{h('003')}</p>

          <div className="mt-6 max-w-md rounded-2xl bg-neutral-950/80 p-4 ring-1 ring-white/20 backdrop-blur-sm sm:p-5" data-testid="biz-price-card">
            <div className="flex items-center gap-4">
              <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary"><Users className="size-8 text-primary-foreground" strokeWidth={1.5} aria-hidden="true" /></span>
              <div>
                <Eyebrow className="text-[10px]">{h('004')}</Eyebrow>
                <div className="mt-1.5"><Price text={h('005')} amountClass="text-5xl" perClass="text-2xl text-white/90" /></div>
              </div>
            </div>
            <SignUpButton label={h('006')} className="mt-4 focus-visible:ring-white" testId="biz-cta-hero" />
            <p className="mt-3 text-center text-sm text-white/90">{h('007')}</p>
          </div>
          <div className="mt-5 max-w-md text-center"><ArrowLink href="#how-it-works" className="text-white">{h('008')}</ArrowLink></div>
        </div>
      </section>

      <main>
        {/* 2 - Benefits */}
        <Section>
          <Eyebrow>{h('009')}</Eyebrow>
          <Title text={h('010')} className="mt-2 max-w-xl text-[36px] sm:text-5xl" />
          <ul className="mt-7 space-y-5 sm:grid sm:grid-cols-3 sm:gap-6 sm:space-y-0">
            {benefits.map(([Icon, title, body]) => (
              <li key={title} className="flex items-start gap-4 sm:flex-col" data-testid="biz-benefit">
                <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary/10"><Icon className="size-7 text-primary" strokeWidth={1.5} aria-hidden="true" /></span>
                <div>
                  <p className="text-[17px] font-semibold leading-tight">{h(title)}</p>
                  <p className="mt-1 text-[15px] leading-snug text-neutral-600">{h(body)}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        {/* 3 - Example */}
        <section className="relative isolate overflow-hidden bg-neutral-950 text-white">
          <Image src="/business-home/hero-bokeh.jpg" alt="" fill sizes="100vw" loading="lazy" className="-z-20 object-cover" unoptimized />
          <div className="absolute inset-0 -z-10 bg-black/60" aria-hidden="true" />
          <div className="mx-auto grid max-w-5xl grid-cols-[132px_1fr] items-center gap-5 px-5 py-10 sm:grid-cols-[210px_1fr] sm:gap-12 sm:px-8 sm:py-14">
            <div data-testid="biz-phone"><DemoPhone screen={giftKind === 'value' ? 'choice' : 'surprise'} /></div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/90">{h('017')}</p>
              <Title text={h('018')} className="mt-1.5 text-[28px] sm:text-5xl" />
              <div role="tablist" aria-label={h('018')} className="mt-5 inline-flex rounded-full border border-white/70 p-0.5">
                {[['value', '019'], ['offer', '020']].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={giftKind === key}
                    data-testid={`biz-kind-${key}`}
                    onClick={() => setGiftKind(key)}
                    className={`whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13px] font-semibold transition-colors sm:px-4 sm:text-sm ${giftKind === key ? 'bg-white text-neutral-900' : 'text-white'}`}
                  >
                    {h(label)}
                  </button>
                ))}
              </div>
              <p className="mt-4 max-w-md text-[14px] leading-relaxed text-white/90 sm:text-[15px]">{h('021')}</p>
              <ArrowLink href="/how-it-works#buy-and-redeem" className="mt-4 text-white">{h('022')}</ArrowLink>
            </div>
          </div>
        </section>

        {/* 4 - How it works */}
        <Section id="how-it-works">
          <Eyebrow>{h('023')}</Eyebrow>
          <Title text={h('024')} className="mt-2 text-[34px] sm:text-5xl" />
          <ol className="mt-7 space-y-5" data-testid="biz-steps">
            {steps.map(([title, body], i) => (
              <li key={title} className="relative flex gap-4">
                {i < steps.length - 1 && <span className="absolute -bottom-5 left-[21px] top-11 w-px bg-primary" aria-hidden="true" />}
                <span className="relative z-10 flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-bold text-white">{i + 1}</span>
                <div className="pt-0.5">
                  <p className="text-[17px] font-semibold leading-tight">{h(title)}</p>
                  <p className="mt-1 text-[15px] leading-snug text-neutral-600">{h(body)}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-8 grid grid-cols-3 items-start gap-2 sm:gap-6" data-testid="biz-screens">
            {screens.map(([key, screen]) => {
              const [label, text] = h(key).split(' — ');
              return (
                <div key={key} className="text-center">
                  <p className="text-sm font-semibold">{label}</p>
                  <p className="mx-auto mb-2 mt-0.5 min-h-[3.6em] max-w-[9rem] text-[11px] leading-tight text-neutral-500 sm:text-xs">{text}</p>
                  <DemoPhone screen={screen} />
                </div>
              );
            })}
          </div>
          <ArrowLink href="/how-it-works" className="mt-6 text-neutral-900">{h('031')}</ArrowLink>
        </Section>

        {/* 5 - Annual subscription */}
        <Section id="pricing" className="pt-0 sm:pt-0">
          <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#2A0710] via-[#4A0B18] to-[#1B040A] p-6 text-white ring-1 ring-primary/50 sm:p-10" data-testid="biz-subscription">
            <Eyebrow>{h('035')}</Eyebrow>
            <Title text={h('036')} className="mt-2 max-w-2xl text-[30px] sm:text-[40px]" />
            <div className="mt-4 grid items-center gap-6 sm:grid-cols-2">
              <Price text={h('037')} amountClass="text-[72px] sm:text-[88px]" perClass="text-2xl text-white/90" vatClass="text-sm text-white/85" />
              <ul className="space-y-2.5">
                {included.map((key) => (
                  <li key={key} className="flex items-start gap-3 text-[15px] leading-snug">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary"><Check className="size-3.5 text-white" strokeWidth={3} aria-hidden="true" /></span>
                    <span>{h(key)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="mt-5 flex items-center gap-4 border-t border-white/40 pt-4">
              <CreditCard className="size-9 shrink-0" strokeWidth={1.4} aria-hidden="true" />
              <div>
                <p className="text-[16px] leading-snug">{h('042')}</p>
                <p className="text-[14px] leading-snug text-white/85">{h('043')}</p>
              </div>
            </div>
            <SignUpButton label={h('044')} className="mt-5 focus-visible:ring-white" testId="biz-cta-subscription" />
            <p className="mt-3 text-center text-sm text-white">{h('045')}</p>
            <p className="mt-1 text-center text-sm text-white/85">{h('046')}</p>
          </div>
        </Section>

        {/* 6 - FAQ and lower links */}
        <Section className="max-w-3xl pt-0 sm:pt-0">
          <Eyebrow>{h('047')}</Eyebrow>
          <Title text={h('048')} className="mt-2 text-[34px] sm:text-5xl" />
          <div className="mt-4" data-testid="biz-faq">
            {faq.map(([q, a]) => <FaqItem key={q} q={h(q)} a={h(a)} />)}
          </div>
          <div className="mt-5 space-y-3">
            <ActionCard href="/contact" icon={MessageCircle} title={questionTitle} action={questionAction} tinted testId="biz-contact" />
            <ActionCard href={giftsHref} icon={Gift} title={giftTitle} action={live ? t('website.navigation.006') : giftAction} testId="biz-gifts-link" />
          </div>
        </Section>
      </main>
      <SiteFooter />
    </div>
  );
}
