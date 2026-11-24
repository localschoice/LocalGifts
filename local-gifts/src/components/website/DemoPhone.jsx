'use client';

/**
 * The small phone screens on the public pages, rendered live so they follow the NL/EN switch. Their text is the handoff's
 * website.demo.* strings (split on " · "). Demonstration only: DEMO-1234 is not redeemable and the QR pattern below is decorative, so
 * it cannot be scanned as a real Gift.
 */
import Image from 'next/image';
import { Check, Circle } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

const QR_SIZE = 21;

function isFinder(x, y) {
  const near = (v) => v < 7 || v >= QR_SIZE - 7;
  return near(x) && near(y) && !(x >= QR_SIZE - 7 && y >= QR_SIZE - 7);
}

function finderCell(x, y) {
  const fx = x < 7 ? x : x - (QR_SIZE - 7);
  const fy = y < 7 ? y : y - (QR_SIZE - 7);
  const edge = fx === 0 || fx === 6 || fy === 0 || fy === 6;
  const core = fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4;
  return edge || core;
}

const QR_CELLS = Array.from({ length: QR_SIZE * QR_SIZE }, (_, i) => {
  const x = i % QR_SIZE;
  const y = Math.floor(i / QR_SIZE);
  const on = isFinder(x, y) ? finderCell(x, y) : (x * 7 + y * 13 + x * y) % 3 === 0;
  return on ? `M${x} ${y}h1v1h-1z` : '';
}).join('');

function DemoQr() {
  return (
    <svg viewBox={`0 0 ${QR_SIZE} ${QR_SIZE}`} className="mx-auto w-[62%]" aria-hidden="true">
      <path d={QR_CELLS} />
    </svg>
  );
}

function Frame({ children }) {
  // The outer element is the container, so every cqw inside (the corners included) scales with the phone, not the viewport.
  return (
    <div className="mx-auto w-full max-w-[210px] [container-type:inline-size]" data-testid="demo-phone">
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

function Photo({ src }) {
  return (
    <span className="relative mt-[4cqw] block aspect-[5/4] w-full overflow-hidden rounded-[4cqw]">
      <Image src={src} alt="" fill sizes="210px" loading="lazy" className="object-cover" />
    </span>
  );
}

function Tick() {
  return (
    <span className="mx-auto mt-[12cqw] flex size-[26cqw] items-center justify-center rounded-full bg-emerald-600 text-white">
      <Check className="size-[15cqw]" strokeWidth={3} aria-hidden="true" />
    </span>
  );
}

const Big = ({ children }) => <p className="mt-[4cqw] text-[9cqw] font-bold leading-tight">{children}</p>;
const Small = ({ children }) => <p className="mt-[1cqw] text-[6.5cqw] leading-tight text-neutral-500">{children}</p>;

/** @param {{ screen: 'purchase'|'received'|'redeemed'|'selection'|'waiting'|'redeemedValue'|'valueGift' }} props */
export function DemoPhone({ screen }) {
  const { t } = useLocalization();
  const parts = (key) => t(key, '').split(' · ');

  if (screen === 'purchase') {
    const [title, business, cta] = parts('website.demo.001');
    return <Frame><Photo src="/coming-soon/card-dinner.jpg" /><Big>{title}</Big><Small>{business}</Small><Cta>{cta}</Cta></Frame>;
  }
  if (screen === 'received') {
    const [title, business, show, code, status, cta] = parts('website.demo.002');
    return (
      <Frame>
        <Big>{title}</Big><Small>{business}</Small><Small>{show}</Small>
        <span className="mt-[3cqw] block"><DemoQr /></span>
        <p className="mt-[3cqw] text-[7.5cqw] font-bold">{code}</p>
        <p className="mt-[1cqw] flex items-center justify-center gap-[1.5cqw] text-[6.5cqw] font-semibold text-emerald-700">
          <Circle className="size-[4cqw] fill-current" aria-hidden="true" />{status}
        </p>
        <Cta>{cta}</Cta>
      </Frame>
    );
  }
  if (screen === 'redeemed') {
    const [headline, title, business, cta] = parts('website.demo.003');
    return <Frame><Tick /><Big>{headline}</Big><p className="mt-[5cqw] text-[8cqw] font-semibold leading-tight">{title}</p><Small>{business}</Small><Cta>{cta}</Cta></Frame>;
  }
  if (screen === 'selection') {
    const [title, business, price, cta] = parts('website.demo.004');
    return <Frame><Photo src="/website/demo-bouquet.jpg" /><Big>{title}</Big><Small>{business}</Small><p className="mt-[2cqw] text-[9cqw] font-bold">{price}</p><Cta>{cta}</Cta></Frame>;
  }
  if (screen === 'waiting') {
    const [headline, cta] = parts('website.demo.005');
    return <Frame><Photo src="/home/help-gift.jpg" /><Big>{headline}</Big><Cta>{cta}</Cta></Frame>;
  }
  if (screen === 'redeemedValue') {
    const [headline, amount, note] = parts('website.demo.006');
    return <Frame><Tick /><Big>{headline}</Big><p className="mt-[6cqw] text-[12cqw] font-bold">{amount}</p><Small>{note}</Small></Frame>;
  }
  const [business, amount, kind, cta] = parts('website.demo.007');
  return <Frame><Photo src="/coming-soon/card-local.jpg" /><Big>{business}</Big><p className="mt-[1cqw] text-[12cqw] font-bold leading-tight">{amount}</p><Small>{kind}</Small><Cta>{cta}</Cta></Frame>;
}
