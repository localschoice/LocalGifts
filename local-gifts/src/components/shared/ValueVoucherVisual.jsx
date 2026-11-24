'use client';

/**
 * Review #3 — Premium Value Gift visual.
 *
 * The four approved blank cards (public/vouchers/value-{10,25,50,100}.jpg:
 * €10 champagne, €25 midnight blue, €50 burgundy, €100 matte black) carry
 * only the static artwork (LG mark, "LocalGifts ×", watermark). Everything
 * that varies per Gift is written here as live text so it is always
 * correct: the amount, the business name and the NL/EN wording.
 *
 * Placement: all four cards share one pose (measured with a grid overlay),
 * so one layout covers them. The text layer is a box exactly the size of
 * the card, centred on it and rotated by the card's own tilt; children are
 * positioned in that box's own (card-local) percentages. Font sizes use
 * container-query width units (`cqw`) so the text scales with the image at
 * any rendered size.
 *
 * Voucher Strategy 1.0: fixed-amount Gifts now show the real Gift card
 * (`@/components/voucher`). This artwork remains only for the Flexible tile,
 * which has no single amount or colour until the customer picks one.
 */
import { cn } from '@/lib/utils';
import { useLocalization } from '@/providers/LocalizationProvider';
import { VoucherCardFront } from '@/components/voucher/VoucherCardFront';
import { fromGiftPreview } from '@/lib/voucher/model';

export const VOUCHER_TIER_CENTS = [1000, 2500, 5000, 10000];

export function closestVoucherTier(cents) {
  return VOUCHER_TIER_CENTS.reduce((best, t) => (Math.abs(t - cents) < Math.abs(best - cents) ? t : best), VOUCHER_TIER_CENTS[0]);
}

// Card geometry, measured on the 4 approved images (percent of the image):
// centre of the card, its width/height along its own axes, and its tilt.
const CARD = { cx: 50.6, cy: 48.4, w: 75.2, h: 45.6, rotate: -4.3 };
// The emerald Flexible card was generated with a slightly different pose
// (more tilt, a touch lower), measured the same way.
const CARD_FLEX = { cx: 52.0, cy: 51.7, w: 73.8, h: 44.4, rotate: -6.7 };

// Per-tier text colours (foil/ink on the card). The business-name line sits
// next to the baked "LocalGifts ×", so it matches that ink.
const TIERS = {
  1000: { name: '#4a3b30', amount: 'linear-gradient(180deg,#b98a52 0%,#8a5a2b 55%,#6b4220 100%)', sub: '#7a5a3a', shadow: '0 1px 0 rgba(255,255,255,.55)' },
  2500: { name: '#e8e2d4', amount: 'linear-gradient(180deg,#f6eddb 0%,#e3d3b4 60%,#cdb990 100%)', sub: '#d6cdbb', shadow: '0 1px 1px rgba(0,0,0,.35)' },
  5000: { name: '#f1ddd0', amount: 'linear-gradient(180deg,#faead9 0%,#efd3bd 60%,#dcb59b 100%)', sub: '#e6c9b6', shadow: '0 1px 1px rgba(0,0,0,.35)' },
  10000: { name: '#e4e0d8', amount: 'linear-gradient(180deg,#f4efe4 0%,#ddd3bf 60%,#c3b69c 100%)', sub: '#cfc8ba', shadow: '0 1px 1px rgba(0,0,0,.4)' },
};

// Flexible voucher: any amount the customer picks, so the big line is the word.
const FLEX_TIER = { name: '#ede6d3', amount: 'linear-gradient(180deg,#f3e3b5 0%,#dcc183 60%,#c3a265 100%)', sub: '#d9c490', shadow: '0 1px 1px rgba(0,0,0,.4)' };

const COPY = {
  nl: { flex: 'Flexibel', word: 'TEGOEDBON', footer: (n) => `Geldig bij ${n} • Voorwaarden van toepassing` },
  en: { flex: 'Flexible', word: 'VOUCHER', footer: (n) => `Valid at ${n} • Terms apply` },
};

export function formatVoucherAmount(cents, locale) {
  const euros = cents / 100;
  if (Number.isInteger(euros)) return `€${euros}`;
  return `€${euros.toFixed(2)}`.replace('.', locale === 'nl' ? ',' : '.');
}

/**
 * @param {{ valueCents: number, businessName?: string, locale?: 'nl'|'en', className?: string }} props
 */
export function ValueVoucherVisual({ valueCents, businessName, locale = 'en', className, flexible = false }) {
  const tier = flexible ? 'flex' : closestVoucherTier(valueCents);
  const colors = flexible ? FLEX_TIER : TIERS[tier];
  const card = flexible ? CARD_FLEX : CARD;
  const copy = COPY[locale] ?? COPY.en;
  const name = (businessName ?? '').trim();
  const amount = flexible ? copy.flex : formatVoucherAmount(valueCents, locale);

  // Text scales down for long values/names so it never runs into the
  // watermark (right ~35% of the card) or off the card.
  const amountSize = Math.min(20, 66 / (amount.length * 0.6));
  const nameSize = Math.min(3.5, 50 / Math.max(name.length, 1));
  const footer = name ? copy.footer(name) : '';
  const footerSize = Math.min(1.75, 44 / Math.max(footer.length * 0.5, 1));

  return (
    <div
      className={cn('relative aspect-square w-full overflow-hidden bg-muted', className)}
      style={{ containerType: 'inline-size' }}
      role="img"
      aria-label={`${amount} ${copy.word.toLowerCase()}${name ? ` ${name}` : ''}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- local static asset */}
      <img src={flexible ? '/vouchers/value-flexible.jpg' : `/vouchers/value-${tier / 100}.jpg`} alt="" aria-hidden="true" className="absolute inset-0 size-full object-cover" draggable={false} />
      <div
        className="pointer-events-none absolute font-[ui-serif,Georgia,'Times_New_Roman',serif]"
        style={{
          left: `${card.cx}%`,
          top: `${card.cy}%`,
          width: `${card.w}%`,
          height: `${card.h}%`,
          transform: `translate(-50%,-50%) rotate(${card.rotate}deg)`,
          transformOrigin: 'center',
        }}
        aria-hidden="true"
      >
        {name && (
          <span
            className="absolute truncate whitespace-nowrap"
            style={{ left: '51.6%', top: '22.3%', width: '40%', transform: 'translateY(-50%)', fontSize: `${nameSize}cqw`, lineHeight: 1, color: colors.name }}
          >
            {name}
          </span>
        )}
        <span
          className="absolute whitespace-nowrap font-medium leading-none tracking-tight"
          style={{
            left: '7.4%',
            top: '50%',
            transform: 'translateY(-50%)',
            fontSize: `${amountSize}cqw`,
            backgroundImage: colors.amount,
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
            filter: `drop-shadow(${colors.shadow.includes('255') ? '0 1px 0 rgba(255,255,255,.55)' : '0 1px 1px rgba(0,0,0,.4)'})`,
          }}
        >
          {amount}
        </span>
        <span
          className="absolute whitespace-nowrap"
          style={{ left: '7.9%', top: '79.5%', transform: 'translateY(-50%)', fontSize: '4.2cqw', letterSpacing: '0.3em', lineHeight: 1, color: colors.sub }}
        >
          {copy.word}
        </span>
        {footer && (
          <span
            className="absolute truncate whitespace-nowrap"
            style={{ left: '7.9%', top: '92.5%', width: '58%', transform: 'translateY(-50%)', fontSize: `${footerSize}cqw`, lineHeight: 1, color: colors.sub }}
          >
            {footer}
          </span>
        )}
      </div>
    </div>
  );
}

/** True when a Gift is a fixed-amount Value voucher that gets the premium rendered card. */
export function isVoucherGift(gift) {
  return !!gift && gift.type === 'value' && (!!gift.is_flexible_value || (typeof gift.value_cents === 'number' && gift.value_cents > 0));
}

/**
 * Drop-in for a Gift's `<img>`/`<Image fill>` inside a `relative overflow-hidden`
 * parent of ANY aspect ratio. The card keeps its own 1600:1009 ratio and is fitted
 * inside the parent, so required text is never cropped. `gift` can be a gifts row
 * or an issued-Gift row: the colour comes from the original `value_cents`, so a
 * partly used Gift keeps its denomination art.
 */
export function VoucherFill({ gift, businessName, locale, className }) {
  const { locale: uiLocale } = useLocalization();
  const resolvedLocale = locale ?? uiLocale;
  const name = businessName ?? gift.location?.name;
  if (gift.is_flexible_value) {
    return (
      <ValueVoucherVisual
        valueCents={gift.value_cents}
        flexible
        businessName={name}
        locale={resolvedLocale}
        className={cn('absolute inset-x-0 top-1/2 -translate-y-1/2', className)}
      />
    );
  }
  const card = fromGiftPreview({ ...gift, business_name: name }, resolvedLocale);
  return (
    <div className={cn('absolute inset-0 grid place-items-center', className)} style={{ containerType: 'size' }}>
      <div style={{ width: 'min(100cqw, 158.57cqh)' }}><VoucherCardFront card={card} locale={resolvedLocale} /></div>
    </div>
  );
}
