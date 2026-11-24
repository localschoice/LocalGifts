'use client';

/** Small building blocks shared by the public website pages. All text comes in as already-translated strings. */
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { hand, serif } from './fonts';

export const SIGN_UP_HREF = '/sign-up?type=business';
export const BUSINESS_LOGIN_HREF = '/sign-in?next=/business';

export function Eyebrow({ children, className = '' }) {
  return <p className={`text-[11px] font-bold uppercase tracking-[0.22em] text-primary ${className}`}>{children}</p>;
}

/** Headline in the display face: each sentence on its own line, the closing full stop in red, as in the mockups. */
export function Title({ as: Tag = 'h2', text, className = '', ...rest }) {
  const sentences = text.split(/(?<=[.?!])\s+/);
  return (
    <Tag className={`${serif.className} font-bold leading-[1.08] ${className}`} {...rest}>
      {sentences.map((sentence, i) => (
        <span key={i} className="block">
          {sentence.endsWith('.') ? <>{sentence.slice(0, -1)}<span className="text-primary">.</span></> : sentence}
        </span>
      ))}
    </Tag>
  );
}

/** "€99 / year · excl. VAT" shown as the big price from the mockups; the wording stays the supplied string. */
export function Price({ text, amountClass = 'text-5xl', perClass = 'text-xl', vatClass = 'text-sm text-white/80' }) {
  const [main, vat] = text.split(' · ');
  const [amount, per] = main.split(' / ');
  return (
    <div className="leading-none">
      <p>
        <span className={`${serif.className} font-bold [font-variant-numeric:lining-nums] ${amountClass}`}>{amount}</span>{' '}
        <span className={`font-medium ${perClass}`}>/ {per}</span>
      </p>
      <p className={`mt-1 ${vatClass}`}>{vat}</p>
    </div>
  );
}

export function SignUpButton({ label, className = '', testId }) {
  return (
    <Link
      href={SIGN_UP_HREF}
      data-testid={testId}
      className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-[15px] font-semibold text-primary-foreground transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${className}`}
    >
      {label} <ArrowRight className="size-4" aria-hidden="true" />
    </Link>
  );
}

export function ArrowLink({ href, children, className = '' }) {
  return (
    <Link href={href} className={`inline-flex items-center gap-1.5 text-sm font-semibold underline underline-offset-4 ${className}`}>
      {children} <ArrowRight className="size-4" aria-hidden="true" />
    </Link>
  );
}

/** The required companion to every LocalGifts commission or transaction-fee claim. */
export function ProviderFeeNote({ className = 'text-neutral-500' }) {
  const { t } = useLocalization();
  return <p data-testid="provider-fee-note" className={`text-xs leading-snug ${className}`}>{t('shared.provider_fees')}</p>;
}

/** The soft "Still have a question? / Get in touch" rows. */
export function ActionCard({ href, icon: Icon, title, action, tinted = false, testId }) {
  return (
    <Link href={href} data-testid={testId} className={`flex items-center gap-4 rounded-2xl p-4 transition-colors ${tinted ? 'bg-primary/5 hover:bg-primary/10' : 'bg-white ring-1 ring-black/5 hover:bg-neutral-50'}`}>
      <Icon className="size-8 shrink-0 text-primary" strokeWidth={1.6} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className={`${serif.className} block text-lg font-bold leading-tight`}>{title}</span>
        <span className="mt-0.5 block text-sm text-neutral-600">{action}</span>
      </span>
      <ArrowRight className="size-5 shrink-0 text-primary" aria-hidden="true" />
    </Link>
  );
}

/** A photo with a chalkboard carrying real, translatable text (the mockups bake older wording into the image). */
export function ChalkPhoto({ src, text, className = '', sizes = '100vw' }) {
  return (
    <figure className={`relative isolate flex items-center justify-center overflow-hidden ${className}`}>
      <Image src={src} alt="" fill sizes={sizes} loading="lazy" className="-z-10 object-cover" />
      <figcaption className={`${hand.className} max-w-[70%] rounded-md border-[6px] border-[#6b4a2f] bg-neutral-900/90 px-6 py-5 text-center text-2xl leading-tight text-white shadow-xl sm:text-3xl`}>
        {text}
      </figcaption>
    </figure>
  );
}
