'use client';

/**
 * LocalGifts 1.0 section 6 + A1 - the INSIDE of a Gift Card. A card with clean art renders ArtSpread (two pages over the art, one page at a time when
 * narrow); a card sold before A1 keeps the layout below. Left: the personal message (greeting, text, sender). Right: the ACTUAL gift
 * (image, name, business, the value amount of a Value gift or the details of an Offer gift - never a made-up amount) and the
 * "View your gift" button. Stacked on a phone, side by side from `sm`. The card's template never changes what is shown on the right.
 */
import { useState } from 'react';
import Image from 'next/image';
import { Gift as GiftIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatEuro } from '@/lib/formatCustomer';
import { giftTitle } from '@/lib/giftTitle';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import { cardArtUrl, cardMessageSize, isLongCardMessage } from '@/lib/giftCards';
import { cardArtFor } from './giftCardThemes';
import './giftcard.css';

const COPY = {
  en: { dear: 'Dear {name},', dearAnon: 'Hello!', from: 'From', someone: 'Someone special', value: '{amount} to spend at {business}', view: 'View your gift', noMessage: 'A gift, just for you.', messageHeading: 'Personal message', giftHeading: 'Your gift', love: 'Love,', pageMessage: 'Message', pageGift: 'Gift', pages: 'Card pages', localGift: 'A local gift' },
  nl: { dear: 'Lieve {name},', dearAnon: 'Hoi!', from: 'Van', someone: 'Iemand speciaal', value: '{amount} te besteden bij {business}', view: 'Bekijk je cadeau', noMessage: 'Een cadeau, speciaal voor jou.', messageHeading: 'Persoonlijk bericht', giftHeading: 'Jouw cadeau', love: 'Liefs,', pageMessage: 'Bericht', pageGift: 'Cadeau', pages: 'Kaartpagina’s', localGift: 'Een lokaal cadeau' },
};

/** One page of the inside spread: its half of the art, with the panel on top. */
function ArtPage({ side, layout, active, url, watermark, broken, onBroken, children, panel }) {
  return (
    <div className="gc-page" data-side={side} data-active={active} style={{ backgroundColor: layout.bg }}>
      {!broken && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url('inside-md.webp')} srcSet={`${url('inside-md.webp')} 1000w, ${url('inside.webp')} 1600w`} sizes="(min-width: 640px) 760px, 200vw" loading="lazy" decoding="async" alt="" onError={onBroken} className="gc-page-art" />
      )}
      {!broken && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={watermark} alt="" aria-hidden="true" loading="lazy" className="pointer-events-none absolute select-none" style={{ right: '11cqw', bottom: '6.5cqw', width: '10.4cqw', opacity: 0.2 }} />
      )}
      <div className="gc-panel" style={{ top: `${layout.top ?? 16}%`, bottom: `${layout.bottom ?? 18.2}%`, ...panel, backgroundColor: layout.panel, color: layout.body }}>{children}</div>
    </div>
  );
}

function ArtSpread({ layout, artVersion, code, c, greeting, sender, message, gift, title, businessName, imageUrl, credit, description, onViewGift, viewHref, interactive, videoSlot, className }) {
  const [page, setPage] = useState('message');
  const [broken, setBroken] = useState(false);
  const url = (file) => cardArtUrl(artVersion, code, file);
  const text = message?.trim() ? message : c.noMessage;
  const heading = (label) => (
    <div className="shrink-0 text-center" style={{ color: layout.heading }}>
      <p className="gc-serif" style={{ fontSize: '5.4cqw', lineHeight: 1.2 }}>{label}</p>
      <span aria-hidden="true" className="mx-auto block" style={{ marginTop: '2.2cqw', width: '44cqw', height: 'max(1px, 0.25cqw)', backgroundColor: layout.rule }} />
    </div>
  );
  const ctaStyle = { backgroundColor: layout.btn, color: layout.btnInk, fontSize: '3.7cqw', minHeight: '2.75rem' };
  const ctaClass = 'gc-sans mt-auto flex w-full shrink-0 items-center justify-center rounded-xl px-3 font-medium shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2';
  const tab = (key, label) => (
    <button key={key} type="button" role="tab" aria-selected={page === key} onClick={() => setPage(key)} data-testid={`giftcard-page-${key}`} className={cn('min-h-11 flex-1 rounded-full px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', page === key ? 'bg-primary text-primary-foreground' : 'text-navy')}>{label}</button>
  );
  return (
    <div data-testid="giftcard-inside" data-card={code} className={cn('gc-spread w-full', className)}>
      <div role="tablist" aria-label={c.pages} className="gc-page-tabs mb-3 flex gap-1 rounded-full bg-muted p-1">
        {tab('message', c.pageMessage)}
        {tab('gift', c.pageGift)}
      </div>
      <div className="gc-pages overflow-hidden rounded-xl shadow-lg ring-1 ring-black/10">
        <ArtPage side="left" layout={layout} active={page === 'message'} url={url} watermark={`/greeting-cards/${artVersion}/lg-watermark.png`} broken={broken} onBroken={() => setBroken(true)} panel={isLongCardMessage(message) ? { left: '7%', right: '6%', top: '7%', bottom: '7%' } : { left: '14.7%', right: '9.1%' }}>
          {heading(c.messageHeading)}
          <div className="gc-sans min-h-0 flex-1 overflow-y-auto" tabIndex={0} data-testid="giftcard-message-area" style={{ marginTop: '4cqw', fontSize: `${cardMessageSize(message)}cqw`, lineHeight: 1.45 }}>
            <p className="font-medium" data-testid="giftcard-greeting">{greeting}</p>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]" style={{ marginTop: '2.4cqw' }} data-testid="giftcard-message">{text}</p>
            {videoSlot && <div style={{ marginTop: '2.4cqw' }}>{videoSlot}</div>}
            <p className="gc-serif italic [overflow-wrap:anywhere]" style={{ marginTop: '3cqw', fontSize: '1.15em' }} data-testid="giftcard-sender">{c.love} {sender}</p>
          </div>
        </ArtPage>
        <ArtPage side="right" layout={layout} active={page === 'gift'} url={url} watermark={`/greeting-cards/${artVersion}/lg-watermark.png`} broken={broken} onBroken={() => setBroken(true)} panel={{ left: '12.5%', right: '14.5%' }}>
          {heading(c.giftHeading)}
          <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto text-center" data-testid="giftcard-gift" style={{ marginTop: '3cqw', padding: '2.6cqw', gap: '1.6cqw', backgroundColor: layout.box, border: `max(1px, 0.2cqw) solid ${layout.rule}`, borderRadius: '2.6cqw' }}>
            {gift && (isVoucherGift(gift) || imageUrl) ? (
              <div className="relative w-full shrink-0 overflow-hidden" style={{ height: '24cqw', borderRadius: '1.6cqw' }}>
                {isVoucherGift(gift)
                  ? <VoucherFill gift={gift} businessName={businessName} />
                  : <Image src={imageUrl} alt="" fill sizes="240px" className="object-cover" unoptimized />}
              </div>
            ) : <GiftIcon aria-hidden="true" className="shrink-0" style={{ width: '9cqw', height: '9cqw', color: layout.heading }} strokeWidth={1.3} />}
            <p className="gc-serif line-clamp-2 [overflow-wrap:anywhere]" style={{ color: layout.heading, fontSize: '4.8cqw', lineHeight: 1.15 }} data-testid="giftcard-gift-title">{title}</p>
            <p className="gc-sans line-clamp-1" style={{ fontSize: '3.2cqw' }} data-testid="giftcard-gift-business">{businessName ?? c.localGift}</p>
            {credit != null && <p className="gc-sans font-medium" style={{ fontSize: '3.2cqw' }} data-testid="giftcard-gift-value">{c.value.replace('{amount}', formatEuro(credit)).replace('{business}', businessName ?? '')}</p>}
            {description && <p className="gc-sans line-clamp-2" style={{ fontSize: '3cqw' }} data-testid="giftcard-gift-offer">{description}</p>}
            {interactive && viewHref
              ? <a href={viewHref} className={ctaClass} style={ctaStyle} data-testid="giftcard-view-gift">{c.view}</a>
              : <button type="button" onClick={interactive ? onViewGift : undefined} tabIndex={interactive ? 0 : -1} aria-disabled={!interactive || undefined} className={ctaClass} style={ctaStyle} data-testid="giftcard-view-gift">{c.view}</button>}
          </div>
        </ArtPage>
      </div>
    </div>
  );
}

export function GiftCardInside({ recipientName, senderName, message, gift, locale = 'nl', onViewGift, viewHref, interactive = true, videoSlot = null, className, artVersion = null, code = null }) {
  const c = COPY[locale] ?? COPY.en;
  const title = giftTitle(gift, locale);
  const businessName = gift?.location?.name ?? gift?.business?.name ?? null;
  const imageUrl = gift ? resolveGiftImageUrl(gift) : null;
  const isValue = gift?.type === 'value';
  const credit = isValue ? (gift?.value_cents ?? null) : null;
  const description = !isValue ? ((locale === 'nl' ? gift?.description_nl || gift?.description_en : gift?.description_en || gift?.description_nl)?.trim() || null) : null;
  const greeting = recipientName ? c.dear.replace('{name}', recipientName) : c.dearAnon;
  const sender = senderName && !senderName.includes('@') ? senderName : c.someone;
  const layout = cardArtFor(artVersion, code);
  if (layout) {
    return <ArtSpread layout={layout} artVersion={artVersion} code={code} c={c} greeting={greeting} sender={sender} message={message} gift={gift} title={title} businessName={businessName} imageUrl={imageUrl} credit={credit} description={description} onViewGift={onViewGift} viewHref={viewHref} interactive={interactive} videoSlot={videoSlot} className={className} />;
  }
  const ctaClass = 'flex h-12 w-full items-center justify-center rounded-2xl bg-primary px-5 text-base font-bold text-primary-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

  return (
    <div data-testid="giftcard-inside" className={cn('grid w-full overflow-hidden rounded-3xl bg-white shadow-lg ring-1 ring-black/10 sm:grid-cols-2', className)}>
      <div className="flex flex-col gap-3 bg-[#FBF6EF] p-6 sm:p-7">
        <p className="font-serif text-xl font-semibold text-navy" data-testid="giftcard-greeting">{greeting}</p>
        <p className="whitespace-pre-wrap font-serif text-[16px] leading-relaxed text-navy/90 [overflow-wrap:anywhere]" data-testid="giftcard-message">{message?.trim() ? message : c.noMessage}</p>
        {videoSlot}
        <p className="mt-auto pt-2 font-serif text-[15px] italic text-navy/80" data-testid="giftcard-sender">{c.from} {sender}</p>
      </div>
      <div className="flex flex-col gap-3 p-6 sm:p-7" data-testid="giftcard-gift">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-muted">
          {gift && isVoucherGift(gift)
            ? <VoucherFill gift={gift} businessName={businessName} />
            : imageUrl && <Image src={imageUrl} alt="" fill sizes="(min-width: 640px) 320px, 100vw" className="object-cover" unoptimized />}
        </div>
        <div className="space-y-0.5">
          <p className="text-lg font-extrabold leading-tight text-navy" data-testid="giftcard-gift-title">{title}</p>
          {businessName && <p className="text-sm text-muted-foreground" data-testid="giftcard-gift-business">{businessName}</p>}
          {credit != null && <p className="pt-1 text-sm font-semibold text-primary" data-testid="giftcard-gift-value">{c.value.replace('{amount}', formatEuro(credit)).replace('{business}', businessName ?? '')}</p>}
          {description && <p className="line-clamp-3 pt-1 text-sm text-muted-foreground" data-testid="giftcard-gift-offer">{description}</p>}
        </div>
        {interactive && viewHref
          ? <a href={viewHref} className={cn(ctaClass, 'mt-auto')} data-testid="giftcard-view-gift">{c.view}</a>
          : <button type="button" onClick={interactive ? onViewGift : undefined} tabIndex={interactive ? 0 : -1} aria-disabled={!interactive || undefined} className={cn(ctaClass, 'mt-auto')} data-testid="giftcard-view-gift">{c.view}</button>}
      </div>
    </div>
  );
}
