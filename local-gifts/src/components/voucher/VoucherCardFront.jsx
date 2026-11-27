'use client';

/**
 * Front of a Gift card. The approved mockups are flattened references; this rebuilds their layers (photo, curved panels, tone-on-tone
 * emblem, gold details) so any business, Gift and theme can be drawn. All coordinates are mockup pixels on the 1600x1009 canvas.
 * Value and Offer have different geometry, as in the mockups; the five themes only swap colours.
 */
import { useId } from 'react';
import './voucher.css';
import { BowEmblem } from '@/components/voucher/BowEmblem';
import { GOLD, GiftIcon, StatusPill, u } from '@/components/voucher/cardParts';
import { voucherCopy } from '@/lib/voucher/copy';
import { fitText, shortAmount } from '@/lib/voucher/format';
import { paletteFor } from '@/lib/voucher/theme';
import { voucherStatusKey } from '@/lib/voucher/closedStatus';

const SHOWN_STATUSES = ['REDEEMED', 'EXPIRED', 'BLOCKED', 'REFUND_PENDING', 'REFUNDED'];

// `subtitle` takes the place of the city line when set. Value fronts no longer use it (12 Nov: the type name Zelf kiezen / Choice sits
// on the curve, like Verrassing / Surprise on an Offer, so the name is not printed twice).
function Identity({ card, palette, left, top, maxWidth, lineGap = 1.02, maxLines = 3, subtitle = null }) {
  const name = fitText(card.businessName, { maxWidth, maxLines, maxSize: 150, minSize: 56, charWidth: 0.54, singleLineMin: 96 });
  const nameHeight = name.size * lineGap * name.lines.length;
  const cityTop = top + nameHeight + 26;
  const cityText = subtitle ?? card.city;
  const city = fitText(cityText, { maxWidth, maxLines: 1, maxSize: subtitle ? 42 : 46, minSize: 24, charWidth: subtitle ? 0.72 : 0.88 });
  const ruleTop = (cityText ? cityTop + city.size + 44 : top + nameHeight + 40);
  const sloganTop = ruleTop + 52;
  const slogan = card.slogan ? fitText(card.slogan, { maxWidth: Math.min(maxWidth, 560), maxLines: 3, maxSize: 46, minSize: 28, charWidth: 0.5, balance: true }) : null;
  const ink = '#101114';
  return (
    <>
      <div className="lg-card-abs lg-card-display" style={{ left: u(left), top: u(top), width: u(maxWidth + 40), fontSize: u(name.size), lineHeight: lineGap, color: ink, letterSpacing: '-0.01em' }}>
        {name.lines.map((line) => <div key={line} style={{ whiteSpace: 'nowrap' }}>{line}</div>)}
      </div>
      {subtitle ? (
        <div className="lg-card-abs" style={{ left: u(left), top: u(cityTop), fontSize: u(city.size), fontWeight: 700, letterSpacing: '0.04em', color: ink, whiteSpace: 'nowrap' }}>{subtitle}</div>
      ) : card.city && (
        <div className="lg-card-abs" style={{ left: u(left), top: u(cityTop), fontSize: u(city.size), letterSpacing: '0.3em', color: ink, whiteSpace: 'nowrap' }}>{card.city.toUpperCase()}</div>
      )}
      <div className="lg-card-abs" style={{ left: u(left), top: u(ruleTop), width: u(180), height: u(7), borderRadius: u(4), background: GOLD }} />
      {slogan && (
        <div className="lg-card-abs" style={{ left: u(left), top: u(sloganTop), fontSize: u(slogan.size), lineHeight: 1.32, color: ink }}>
          {slogan.lines.map((line) => <div key={line} style={{ whiteSpace: 'nowrap' }}>{line}</div>)}
        </div>
      )}
      <BowEmblem fill={palette.watermark} className="lg-card-abs" style={{ left: u(80), top: u(812), width: u(150), opacity: 0.09 }} />
    </>
  );
}

function Photo({ card, palette, left, width, height }) {
  if (!card.imageUrl) {
    return <div className="lg-card-abs" style={{ left: u(left), top: 0, width: u(width), height: u(height), background: `linear-gradient(160deg,${palette.mid},${palette.deep})` }} />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- exported to PNG, needs a plain element; the source is a merchant upload
    <img src={card.imageUrl} alt="" crossOrigin="anonymous" className="lg-card-abs" style={{ left: u(left), top: 0, width: u(width), height: u(height), objectFit: 'cover' }} draggable={false} />
  );
}

function ValueFront({ card, palette, id, locale }) {
  const t = voucherCopy(locale);
  const amount = shortAmount(card.originalCents, locale);
  const amountSize = amount.length <= 3 ? 172 : amount.length === 4 ? 150 : Math.max(96, 600 / amount.length);
  // The label must stay on the dark curve: the longer English wording gets a smaller size, not a wider line.
  const label = t('voucher.value_type');
  const labelSize = Math.min(44, Math.floor(440 / (label.length * 0.78)));
  return (
    <>
      {/* Voucher 5+5 correction 7: a Value (Zelf kiezen) front carries no offer photo; the whole card is the colour field with soft waves. */}
      <svg viewBox="0 0 1600 1009" className="lg-card-abs" style={{ inset: 0, width: '100%', height: '100%' }} aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={`${id}p`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={palette.light} /><stop offset="0.6" stopColor={palette.light} /><stop offset="1" stopColor={palette.mid} /></linearGradient>
          <linearGradient id={`${id}d`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={palette.dark1} /><stop offset="1" stopColor={palette.dark2} /></linearGradient>
        </defs>
        <rect x="0" y="0" width="1600" height="1009" fill={`url(#${id}p)`} />
        <path d="M760 0C930 40 1080 110 1200 190C1330 280 1460 330 1600 330V0Z" fill={palette.mid} opacity="0.55" />
        <path d="M1010 0C1120 60 1250 150 1380 190C1460 214 1530 222 1600 220V0Z" fill={palette.deep} opacity="0.35" />
        <path d="M1240 330C1360 400 1480 450 1600 470V330C1480 340 1360 330 1240 330Z" fill={palette.mid} opacity="0.4" />
        <path d="M0 650C120 668 210 760 340 790C470 820 560 845 690 860C745 866 790 840 832 790C790 850 720 930 620 1009H0Z" fill={palette.mid} opacity="0.6" />
        <path d="M0 745C110 742 180 800 290 835C420 880 520 915 640 990L620 1009H0Z" fill={palette.deep} opacity="0.35" />
        <path d="M620 1009C720 925 800 810 910 735C1040 645 1290 588 1600 604V1009Z" fill={`url(#${id}d)`} />
        <path d="M620 1009C720 925 800 810 910 735C1040 645 1290 588 1600 604" fill="none" stroke={palette.edge} strokeWidth="4" opacity="0.8" />
      </svg>
      <BowEmblem fill={palette.watermark} className="lg-card-abs" style={{ left: u(700), top: u(300), width: u(440), opacity: 0.09 }} />
      <Identity card={card} palette={palette} left={85} top={118} maxWidth={830} />
      <div className="lg-card-abs" style={{ right: u(66), top: u(650 + (44 - labelSize) / 2), fontSize: u(labelSize), letterSpacing: '0.16em', color: palette.ink, whiteSpace: 'nowrap' }}>{label}</div>
      <GiftIcon style={{ position: 'absolute', left: u(1012), top: u(745), width: u(132) }} />
      <div className="lg-card-abs" style={{ left: u(1192), top: u(760), width: u(4), height: u(130), background: GOLD }} />
      <div className="lg-card-abs lg-card-display" style={{ left: u(1222), width: u(345), top: u(722), height: u(190), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: u(amountSize), color: palette.ink === '#ffffff' ? '#fbf6ea' : palette.ink, whiteSpace: 'nowrap', letterSpacing: '-0.01em' }}>{amount}</div>
      <div className="lg-card-abs" style={{ left: u(1017), top: u(938), width: u(533), height: u(7), borderRadius: u(4), background: GOLD }} />
    </>
  );
}

function OfferFront({ card, palette, id, locale }) {
  const t = voucherCopy(locale);
  // #2 (approved mockup, 25 Nov 2026): the Gift name keeps its size and place; the Admin-verified t.w.v. sits under it in the circle, above
  // the gold line, in a lighter weight (the colour already follows the verified value, lib/voucher/model). Only a long name that would
  // touch the t.w.v. line moves up.
  const reference = card.referenceValueCents ? `${t('voucher.reference_short')} ${shortAmount(card.referenceValueCents, locale)}` : null;
  const REF_TOP = 822;
  // Room for the name between the "VERRASSING" label (ends ~600) and the t.w.v. line; a long name gets smaller instead of moving up.
  // Without a t.w.v. line (26 Nov 2026: the default, "Toon waarde op de cadeaubon" off) the room ends above the gold line (911), so a
  // three-line name no longer runs into the label.
  const BOTTOM = reference ? REF_TOP - 14 : 897;
  const ROOM = BOTTOM - 604;
  let title = fitText(card.title, { maxWidth: 500, maxLines: 3, maxSize: 118, minSize: 40, charWidth: 0.53 });
  if (title.size * 1.02 * title.lines.length > ROOM) {
    // the largest size whose wrapped name still fits the room, trying 1, 2 and 3 lines
    let best = null;
    for (const n of [1, 2, 3]) {
      const t2 = fitText(card.title, { maxWidth: 500, maxLines: n, maxSize: Math.min(118, Math.floor(ROOM / (1.02 * n))), minSize: 40, charWidth: 0.53 });
      if (t2.lines.length <= n && t2.size * 1.02 * t2.lines.length <= ROOM && (!best || t2.size > best.size)) best = t2;
    }
    title = best ?? fitText(card.title, { maxWidth: 500, maxLines: 3, maxSize: Math.floor(ROOM / 3.06), minSize: 40, charWidth: 0.53 });
  }
  const titleHeight = title.size * 1.02 * title.lines.length;
  const titleCenter = reference ? Math.min(722, BOTTOM - titleHeight / 2) : Math.min(Math.max(722, 604 + titleHeight / 2), BOTTOM - titleHeight / 2);
  return (
    <>
      <Photo card={card} palette={palette} left={760} width={840} height={1009} />
      <svg viewBox="0 0 1600 1009" className="lg-card-abs" style={{ inset: 0, width: '100%', height: '100%' }} aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={`${id}p`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={palette.light} /><stop offset="0.7" stopColor={palette.mid} /><stop offset="1" stopColor={palette.deep} /></linearGradient>
          <linearGradient id={`${id}d`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={palette.dark1} /><stop offset="1" stopColor={palette.dark2} /></linearGradient>
        </defs>
        <path d="M0 0H1040C900 40 800 150 790 300C784 380 830 430 880 500C950 600 980 690 950 790C925 870 860 950 800 1009H0Z" fill={`url(#${id}d)`} />
        <path d="M0 0H990C830 30 720 150 760 300C776 370 820 400 860 520C900 640 900 760 800 860C750 910 700 960 650 1009H0Z" fill={palette.deep} />
        <path d="M0 0H725C650 40 628 130 640 190C650 270 730 330 790 420C840 510 900 600 840 760C800 870 700 950 640 1009H0Z" fill={`url(#${id}p)`} />
        <ellipse cx="1330" cy="830" rx="335" ry="330" fill={`url(#${id}d)`} />
      </svg>
      <BowEmblem fill={palette.watermark} className="lg-card-abs" style={{ left: u(470), top: u(460), width: u(420), opacity: 0.08 }} />
      <Identity card={card} palette={palette} left={100} top={92} maxWidth={530} />
      <div className="lg-card-abs" style={{ left: u(1030), width: u(600), top: u(556), textAlign: 'center', fontSize: u(30), letterSpacing: '0.2em', color: palette.ink, whiteSpace: 'nowrap' }}>{t('voucher.offer_type')}</div>
      <div className="lg-card-abs lg-card-display" style={{ left: u(1030), width: u(600), top: u(titleCenter - titleHeight / 2), textAlign: 'center', fontSize: u(title.size), lineHeight: 1.02, color: palette.ink === '#ffffff' ? '#fbf6ea' : palette.ink }}>
        {title.lines.map((line) => <div key={line} style={{ whiteSpace: 'nowrap' }}>{line}</div>)}
      </div>
      {reference && (
        <div className="lg-card-abs" data-testid="voucher-front-reference" style={{ left: u(1030), width: u(600), top: u(REF_TOP), textAlign: 'center', fontSize: u(58), fontWeight: 400, lineHeight: 1, letterSpacing: '0.01em', color: palette.ink === '#ffffff' ? '#fbf6ea' : palette.ink, whiteSpace: 'nowrap' }}>{reference}</div>
      )}
      {/* Voucher 5+5 correction 7: no gift pictogram and no price on an Offer (Verrassing) front. */}
      <div className="lg-card-abs" style={{ left: u(1184), top: u(911), width: u(358), height: u(5), background: GOLD }} />
    </>
  );
}

export function VoucherCardFront({ card, locale = 'nl', className, 'aria-label': ariaLabel }) {
  const id = useId().replace(/:/g, '');
  const palette = paletteFor(card.theme);
  const t = voucherCopy(locale);
  const detail = card.type === 'value' ? shortAmount(card.originalCents, locale) : card.title;
  return (
    <div className={`lg-card ${className ?? ''}`} role="img" aria-label={ariaLabel ?? t('voucher.front_alt', { business_name: card.businessName, detail })}>
      <div className="lg-card-surface" style={{ background: palette.light }}>
        {card.type === 'value' ? <ValueFront card={card} palette={palette} id={id} locale={locale} /> : <OfferFront card={card} palette={palette} id={id} locale={locale} />}
        {SHOWN_STATUSES.includes(card.status) && <StatusPill label={t(`voucher.status.${voucherStatusKey(card)}`)} palette={palette} style={{ right: u(40), top: u(36) }} />}
      </div>
    </div>
  );
}
