'use client';

/** W04 How it works page. Mockup 03_How_It_Works; exact wording from the website.how_it_works.* copy. */
import Image from 'next/image';
import { motion } from 'motion/react';
import { CircleHelp, CreditCard, Gift, Tag } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { DemoPhone } from './DemoPhone';
import { ActionCard, Eyebrow, SignUpButton, Title } from './siteUi';
import { serif } from './fonts';

const reveal = { hidden: { opacity: 0, y: 16 }, visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } } };

function Section({ id, children, className = '' }) {
  return (
    <motion.section id={id} variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-60px' }} className={`mx-auto w-full max-w-4xl scroll-mt-24 px-5 py-9 sm:px-8 ${className}`}>
      {children}
    </motion.section>
  );
}

function StepNumber({ children }) {
  return <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-bold text-white">{children}</span>;
}

function TypeCard({ icon: Icon, title, text }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-primary/5 p-5">
      <Icon className="size-11 shrink-0 text-primary" strokeWidth={1.4} aria-hidden="true" />
      <div className="border-l border-navy/30 pl-4">
        <p className={`${serif.className} text-xl font-bold`}>{title}</p>
        <p className="mt-1 text-[15px] leading-snug text-navy">{text}</p>
      </div>
    </div>
  );
}

export function HowItWorksPage() {
  const { t } = useLocalization();
  const start = [['009', '010'], ['011', '012'], ['013', '014']];
  // "Bekijk een voorbeeld" on the business page lands here: the same Lunchplek Surprise demo (30 Nov 2026), Select -> Redeem -> Confirmation.
  const buy = [['021', '022', 'surprise'], ['023', '024', 'redeem'], ['025', '026', 'redeemed']];
  const anchors = [['#get-started', '004'], ['#buy-and-redeem', '005'], ['#payouts', '006']];
  const k = (n) => t(`website.how_it_works.${n}`);

  return (
    <div data-testid="how-page">
      <section className="mx-auto w-full max-w-4xl px-5 pt-8 sm:px-8 sm:pt-12">
        <Eyebrow>{k('001')}</Eyebrow>
        <Title as="h1" text={k('002')} className="mt-3 text-[44px] sm:text-6xl" />
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-neutral-600">{k('003')}</p>
        <nav className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-neutral-700">
          {anchors.map(([href, n], i) => (
            <span key={href} className="flex items-center gap-3">
              {i > 0 && <span className="text-primary" aria-hidden="true">·</span>}
              <a href={href} className="underline underline-offset-4 hover:text-primary">{k(n)}</a>
            </span>
          ))}
        </nav>
      </section>

      <div className="relative mx-auto mt-6 aspect-[4/5] w-full max-w-4xl overflow-hidden sm:aspect-[2/1] sm:rounded-2xl">
        <Image src="/coming-soon/card-local.jpg" alt="" fill priority sizes="(min-width: 896px) 896px, 100vw" className="object-cover" />
      </div>

      <Section id="get-started">
        <Eyebrow>{k('007')}</Eyebrow>
        <Title text={k('008')} className="mt-2 text-[34px] sm:text-5xl" />
        <ol className="mt-7 space-y-6">
          {start.map(([title, text], i) => (
            <li key={title} className="relative flex gap-5">
              {i < start.length - 1 && <span className="absolute bottom-[-1.5rem] left-5 top-10 w-px bg-primary" aria-hidden="true" />}
              <StepNumber>{i + 1}</StepNumber>
              <div>
                <p className={`${serif.className} text-[21px] font-bold leading-tight`}>{k(title)}</p>
                <p className="mt-1.5 text-[16px] leading-snug text-neutral-600">{k(text)}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          <TypeCard icon={Gift} title={k('015')} text={k('016')} />
          <TypeCard icon={Tag} title={k('017')} text={k('018')} />
        </div>
      </Section>

      <Section id="buy-and-redeem">
        <Eyebrow>{k('019')}</Eyebrow>
        <Title text={k('020')} className="mt-2 text-[40px] sm:text-5xl" />
        <ol className="mt-6 divide-y divide-neutral-200 sm:grid sm:grid-cols-3 sm:gap-6 sm:divide-y-0">
          {buy.map(([title, text, screen], i) => (
            <li key={title} className="grid grid-cols-[1fr_128px] items-center gap-4 py-5 sm:grid-cols-1 sm:py-0">
              <div>
                <StepNumber>{i + 1}</StepNumber>
                <p className={`${serif.className} mt-3 text-[21px] font-bold leading-tight`}>{k(title)}</p>
                <p className="mt-1.5 text-[15px] leading-snug text-neutral-600">{k(text)}</p>
              </div>
              <DemoPhone screen={screen} />
            </li>
          ))}
        </ol>
      </Section>

      <Section id="payouts" className="border-t border-neutral-100">
        <Eyebrow>{k('027')}</Eyebrow>
        <Title text={k('028')} className="mt-2 text-[34px] sm:text-5xl" />
        <p className="mt-3 text-[17px] leading-relaxed text-neutral-600">{k('029')}</p>
        <div className="mt-5 flex items-center gap-4 rounded-2xl bg-primary/5 p-5">
          <CreditCard className="size-10 shrink-0 text-primary" strokeWidth={1.5} aria-hidden="true" />
          <div className="border-l border-navy/30 pl-4 text-navy">
            <p className="text-[16px] leading-snug">{k('030')}</p>
          </div>
        </div>
      </Section>

      <section className="mx-auto w-full max-w-4xl px-3 sm:px-8">
        <div className="relative isolate overflow-hidden rounded-2xl bg-neutral-950 p-6 text-white sm:p-10" data-testid="how-signup">
          <Image src="/business-home/hero-bokeh.jpg" alt="" fill sizes="(min-width: 896px) 896px, 100vw" loading="lazy" className="-z-20 object-cover" unoptimized />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/90 via-black/70 to-black/30" aria-hidden="true" />
          <Title text={k('031')} className="text-[32px] sm:text-[40px]" />
          {/* Client 29 Dec 2026: no platform pricing here; campaigns and collaborations instead. */}
          <p className="mt-4 max-w-md text-[17px] font-semibold leading-snug">{k('032')}</p>
          <SignUpButton label={k('033')} className="mt-5 sm:w-fit" testId="how-cta" />
          <p className="mt-4 text-sm text-white/90">{k('034')}</p>
        </div>
      </section>

      <div className="mx-auto w-full max-w-4xl px-3 py-5 sm:px-8 sm:py-8">
        <ActionCard href="/contact" icon={CircleHelp} title={k('036')} action={k('037')} tinted />
      </div>
    </div>
  );
}
