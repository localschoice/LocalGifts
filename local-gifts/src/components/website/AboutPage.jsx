'use client';

/** W04 About page. Mockup 02_About; exact wording from the website.about.* copy. */
import Image from 'next/image';
import { motion } from 'motion/react';
import { ArrowRight, CreditCard, Gift, Megaphone, Tag } from 'lucide-react';
import Link from 'next/link';
import { useLocalization } from '@/providers/LocalizationProvider';
import { ChalkPhoto, Eyebrow, SignUpButton, Title } from './siteUi';

const reveal = { hidden: { opacity: 0, y: 16 }, visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } } };
const PHOTOS = ['/coming-soon/card-local.jpg', '/coming-soon/card-dinner.jpg', '/coming-soon/card-moment.jpg'];

function Section({ children, className = '' }) {
  return (
    <motion.section variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-60px' }} className={`mx-auto w-full max-w-3xl px-5 py-9 sm:px-8 ${className}`}>
      {children}
    </motion.section>
  );
}

const body = 'mt-4 text-[17px] leading-relaxed text-neutral-600';

export function AboutPage() {
  const { t } = useLocalization();
  const facts = [
    // Client 29 Dec 2026: no platform pricing; campaigns and collaborations lead.
    [Megaphone, t('website.about.013')],
    [Gift, t('website.about.012')],
    [Tag, t('website.about.014')],
    [CreditCard, t('website.about.015')],
  ];

  return (
    <div data-testid="about-page">
      <section className="mx-auto w-full max-w-3xl px-5 pt-8 sm:px-8 sm:pt-12">
        <Eyebrow>{t('website.about.001')}</Eyebrow>
        <Title as="h1" text={t('website.about.002')} className="mt-3 text-[46px] sm:text-6xl" />
        <p className={`${body} whitespace-pre-line`}>{t('website.about.003')}</p>
        <p className={body}>{t('website.about.004')}</p>
      </section>

      <div className="mx-auto mt-8 grid w-full max-w-3xl grid-cols-3 gap-2 px-4 sm:gap-3 sm:px-8">
        {PHOTOS.map((src) => (
          <span key={src} className="relative block aspect-[9/20] overflow-hidden rounded-xl sm:aspect-[3/4]">
            <Image src={src} alt="" fill sizes="(min-width: 768px) 240px, 33vw" className="object-cover" />
          </span>
        ))}
      </div>

      <Section>
        <Title text={t('website.about.005')} className="text-[40px] sm:text-5xl" />
        <p className={body}>{t('website.about.006')}</p>
        <p className={body}>{t('website.about.007')}</p>
        <p className={body}>{t('website.about.008')}</p>
      </Section>

      <ChalkPhoto src="/coming-soon/card-local.jpg" text={t('website.about.022')} className="mx-auto h-64 max-w-3xl sm:h-80 sm:rounded-2xl" sizes="(min-width: 768px) 768px, 100vw" />

      <Section>
        <Title text={t('website.about.009')} className="text-[40px] sm:text-5xl" />
        <p className={body}>{t('website.about.010')}</p>
        <p className={body}>{t('website.about.011')}</p>
        <ul className="mt-6 divide-y divide-primary/10 rounded-t-xl bg-primary/5 px-5">
          {facts.map(([Icon, label]) => (
            <li key={label} className="flex items-center gap-4 py-3.5 text-[16px]">
              <Icon className="size-7 shrink-0 text-primary" strokeWidth={1.6} aria-hidden="true" /> {label}
            </li>
          ))}
        </ul>
        <SignUpButton label={t('website.about.016')} className="rounded-t-none" testId="about-cta" />
        <p className="mt-2.5 text-center text-sm text-neutral-500">{t('website.about.017')}</p>
      </Section>

      <Section className="border-t border-neutral-100 pb-12">
        <Title text={t('website.about.018')} className="text-[40px] sm:text-5xl" />
        <p className={body}>{t('website.about.019')}</p>
        <p className={body}>{t('website.about.020')}</p>
        <Link href="/how-it-works" className="mt-6 inline-flex h-12 items-center gap-2 rounded-lg border-2 border-neutral-900 px-6 text-[15px] font-semibold transition hover:bg-neutral-900 hover:text-white">
          {t('website.about.021')} <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </Section>
    </div>
  );
}
