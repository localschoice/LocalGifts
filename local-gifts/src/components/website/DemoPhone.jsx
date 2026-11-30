'use client';

/**
 * The small phone screens on the public pages, rendered live so they follow the NL/EN switch. Their text is the website.demo.* strings
 * (split on " · ").
 *
 * Business demo update (30 Nov 2026): every screen shows the same example Gift of "Lunchplek, Haarlem", drawn with the real voucher
 * front (VoucherCardFront, as on the Gift page) and the layout of the real "use your Gift" screen (QR card, gift code pill).
 * Choice = golden EUR 50, Surprise = green "Lunch voor 2" with no t.w.v. The QR encodes a plain "example, not a valid Gift" text and
 * DEMO-0000 uses characters outside the gift-code alphabet (no 0 / O), so neither can ever match a real Gift at a scanner.
 */
import Image from 'next/image';
import { Check, Copy } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { VoucherCardFront } from '@/components/voucher/VoucherCardFront';

const DEMO_CODE = 'DEMO-0000';

function Frame({ children, screen }) {
  // The outer element is the container, so every cqw inside (the corners included) scales with the phone, not the viewport.
  // theme-light: the phone shows the app screen as designed, also on a dark page.
  return (
    <div className="theme-light mx-auto w-full max-w-[210px] [container-type:inline-size]" data-testid="demo-phone" data-screen={screen}>
      <div className="relative aspect-[9/16] w-full overflow-hidden rounded-[11cqw] border-[3px] border-neutral-900 bg-white shadow-lg">
        <span className="absolute left-1/2 top-[1.5%] z-10 h-[1.5%] w-[34%] -translate-x-1/2 rounded-full bg-neutral-900" aria-hidden="true" />
        <div className="flex h-full flex-col px-[7cqw] pb-[7cqw] pt-[11cqw] text-center text-neutral-900">
          <Image src="/brand/localgifts-logo.svg" alt="" width={100} height={31} className="mx-auto h-[10cqw] w-auto mix-blend-multiply" />
          {children}
        </div>
      </div>
    </div>
  );
}

function Cta({ children }) {
  return <span className="mt-auto block rounded-[3cqw] bg-primary px-[2cqw] py-[3.5cqw] text-[6.5cqw] font-semibold leading-tight text-white">{children}</span>;
}

const Big = ({ children }) => <p className="mt-[5cqw] text-[9cqw] font-bold leading-tight">{children}</p>;
const Small = ({ children }) => <p className="mt-[1cqw] text-[6.5cqw] leading-tight text-neutral-500">{children}</p>;

/** The two example Gifts, in the shape VoucherCardFront draws (lib/voucher/model). */
export function demoVoucher(kind, title) {
  if (kind === 'value') return { type: 'value', businessName: 'Lunchplek', city: 'Haarlem', originalCents: 5000, theme: 'yellow' };
  return { type: 'offer', businessName: 'Lunchplek', city: 'Haarlem', title, theme: 'green', imageUrl: '/business-home/demo-lunch.jpg', referenceValueCents: null };
}

function Voucher({ card, locale }) {
  return <div className="mt-[6cqw]" data-testid="demo-voucher" data-kind={card.type}><VoucherCardFront card={card} locale={locale} className="shadow-sm" /></div>;
}

/** @param {{ screen: 'choice'|'surprise'|'redeem'|'redeemed' }} props */
export function DemoPhone({ screen }) {
  const { t, locale } = useLocalization();
  const parts = (key) => t(key, '').split(' · ');
  const [giftTitle, business, chooseCta] = parts('website.demo.009');

  if (screen === 'choice') {
    const [name, city, cta] = parts('website.demo.008');
    return <Frame screen={screen}><Voucher card={demoVoucher('value')} locale={locale} /><Big>{name}</Big><Small>{city}</Small><Cta>{cta}</Cta></Frame>;
  }
  if (screen === 'redeem') {
    const [headline, place, city, showStaff, orCode, qrAlt, codeAlt] = parts('website.demo.010');
    return (
      <Frame screen={screen}>
        <p className="mt-[4cqw] text-[7cqw] font-extrabold leading-tight tracking-tight text-navy">{headline}</p>
        <p className="mt-[1.5cqw] text-[5cqw] leading-tight text-neutral-500">{place} · {city}</p>
        <div className="mt-[4cqw] flex flex-col items-center rounded-[6cqw] bg-muted px-[4cqw] pb-[3.5cqw] pt-[4cqw]">
          {/* eslint-disable-next-line @next/next/no-img-element -- a small static SVG */}
          <img src="/business-home/demo-qr.svg" alt={qrAlt} className="w-[62%] rounded-[3cqw] bg-white p-[2.5cqw]" data-testid="demo-qr" />
          <p className="mt-[3cqw] text-[3.9cqw] font-bold uppercase leading-snug tracking-wide text-muted-foreground">{showStaff}</p>
        </div>
        <p className="mt-[4.5cqw] text-[5.2cqw] font-bold text-navy">{orCode}</p>
        <div className="mt-[2.5cqw] flex items-center justify-center gap-[3cqw] rounded-[4cqw] bg-accent px-[4cqw] py-[3cqw]">
          <span className="font-mono text-[6.4cqw] font-extrabold tracking-widest text-primary" aria-label={codeAlt} data-testid="demo-code">{DEMO_CODE}</span>
          <Copy className="size-[5cqw] shrink-0 text-primary" aria-hidden="true" />
        </div>
      </Frame>
    );
  }
  if (screen === 'redeemed') {
    const [headline, title, place, city, cta] = parts('website.demo.011');
    return (
      <Frame screen={screen}>
        <span className="mx-auto mt-[12cqw] flex size-[26cqw] items-center justify-center rounded-full bg-emerald-500 text-white">
          <Check className="size-[15cqw]" strokeWidth={3} aria-hidden="true" />
        </span>
        <p className="mt-[7cqw] text-[9cqw] font-extrabold leading-tight tracking-tight text-navy">{headline}</p>
        <p className="mt-[6cqw] text-[8cqw] font-semibold leading-tight">{title}</p>
        <Small>{place} · {city}</Small>
        <Cta>{cta}</Cta>
      </Frame>
    );
  }
  // 'surprise' (also step 1, "Select", of the three-step demo)
  return <Frame screen="surprise"><Voucher card={demoVoucher('offer', giftTitle)} locale={locale} /><Big>{giftTitle}</Big><Small>{business}</Small><Cta>{chooseCta}</Cta></Frame>;
}
