'use client';

/**
 * Back of a Gift card: one layout for all themes, conditional content for Value and Offer (spec section 5).
 *
 * `mode`:
 *   live   - an online view. Shows the live remaining balance and a clickable terms link.
 *   static - a saved PNG. Never states a balance: the original amount plus the printed link to the live page.
 * `card.preview` (onboarding, Gift maker) shows placeholders only, never a real date or code.
 */
import Link from 'next/link';
import { Check } from 'lucide-react';
import './voucher.css';
import { BowEmblem } from '@/components/voucher/BowEmblem';
import { PlaceholderQr, u } from '@/components/voucher/cardParts';
import { voucherCopy } from '@/lib/voucher/copy';
import { cardDate, fitText, fullAmount } from '@/lib/voucher/format';
import { paletteFor } from '@/lib/voucher/theme';
import { voucherStatusKey } from '@/lib/voucher/closedStatus';

const USABLE = ['ACTIVE', 'PARTIALLY_REDEEMED'];

function dateValue(iso, card, t, kind) {
  if (card.preview) return t('voucher.issue_placeholder');
  if (iso) return cardDate(iso);
  if (kind === 'expiry') return card.issuedAt ? t('voucher.no_expiry') : t('voucher.after_delivery');
  return '—';
}

function FactRow({ label, value, top }) {
  return (
    <>
      <div className="lg-card-abs lg-card-bold" style={{ left: u(68), top: u(top), fontSize: u(27), color: '#6e6a65', whiteSpace: 'nowrap' }}>{label}</div>
      <div className="lg-card-abs" style={{ left: u(288), top: u(top), fontSize: u(30), color: '#33312e', whiteSpace: 'nowrap', width: u(320), overflow: 'hidden' }}>{value}</div>
    </>
  );
}

function AmountBlock({ card, palette, locale, mode, t }) {
  if (card.type === 'offer') {
    const title = fitText(card.title, { maxWidth: 520, maxLines: 2, maxSize: 52, minSize: 26, charWidth: 0.52 });
    return (
      <>
        <div className="lg-card-abs" style={{ left: u(68), top: u(456), fontSize: u(35), color: '#514e4a' }}>{t('voucher.your_gift')}</div>
        <div className="lg-card-abs lg-card-bold" style={{ left: u(68), top: u(508), fontSize: u(title.size), lineHeight: 1.06, color: palette.heading }}>
          {title.lines.map((line) => <div key={line} style={{ whiteSpace: 'nowrap' }}>{line}</div>)}
        </div>
        {card.referenceValueCents ? (
          <div className="lg-card-abs" style={{ left: u(68), top: u(576), fontSize: u(33), color: '#6e6a65' }}>{t('voucher.reference_short')} {fullAmount(card.referenceValueCents, locale).replace('€ ', '€')}</div>
        ) : null}
      </>
    );
  }
  const isUsed = card.remainingCents != null && card.remainingCents !== card.originalCents;
  return (
    <>
      <div className="lg-card-abs" style={{ left: u(68), top: u(468), fontSize: u(38), color: '#514e4a' }}>{t('voucher.credit_label')}</div>
      <div className="lg-card-abs lg-card-bold" style={{ left: u(68), top: u(518), fontSize: u(70), color: palette.heading, whiteSpace: 'nowrap' }}>{fullAmount(card.originalCents, locale)}</div>
      {mode === 'live' && isUsed && (
        <div className="lg-card-abs" style={{ left: u(370), top: u(524), width: u(210) }}>
          <div style={{ fontSize: u(23), color: '#6e6a65', whiteSpace: 'nowrap' }}>{t('voucher.remaining_label')}</div>
          <div className="lg-card-bold" style={{ fontSize: u(36), color: palette.heading, whiteSpace: 'nowrap' }}>{fullAmount(card.remainingCents, locale)}</div>
        </div>
      )}
      {mode === 'static' && !card.preview && (
        <div className="lg-card-abs" style={{ left: u(370), top: u(546), width: u(210), fontSize: u(25), color: '#6e6a65', whiteSpace: 'nowrap' }}>{t('voucher.static_balance')}</div>
      )}
    </>
  );
}

function CodeBlock({ card, palette, t }) {
  const usable = USABLE.includes(card.status);
  if (!usable) {
    // A chargeback hold reads the same neutral "being reviewed by LocalGifts" line as a failed refund.
    const statusKey = voucherStatusKey(card); // an instance cancelled by LocalGifts reads "Geannuleerd", not "Geblokkeerd"
    const reason = t(`voucher.reason.${['refund_failed', 'chargeback'].includes(card.statusReason) ? 'refund_failed' : statusKey}`);
    return (
      <div className="lg-card-abs" style={{ left: u(1290), top: u(310), width: u(282), height: u(420), borderRadius: u(30), background: palette.tint, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: u(16), padding: u(20), textAlign: 'center' }}>
        <div className="lg-card-bold" style={{ fontSize: u(32), color: palette.heading }}>{t(`voucher.status.${statusKey}`)}</div>
        <div style={{ fontSize: u(25), lineHeight: 1.3, color: '#4c4945' }}>{reason}</div>
      </div>
    );
  }
  if (!card.preview && !card.qrDataUrl) {
    return (
      <div className="lg-card-abs" style={{ left: u(1290), top: u(310), width: u(282), height: u(420), borderRadius: u(30), background: palette.tint, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: u(24), textAlign: 'center', fontSize: u(27), lineHeight: 1.3, color: '#4c4945' }}>
        {t('voucher.code_hidden')}
      </div>
    );
  }
  return (
    <>
      <div className="lg-card-abs" style={{ left: u(1292), top: u(310), width: u(278), height: u(306), background: '#fff', borderRadius: u(34), border: `${u(1.5)} solid #e7e3dc`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: u(236), height: u(236) }}>
          {card.preview
            ? <PlaceholderQr />
            // eslint-disable-next-line @next/next/no-img-element -- a server-generated data URL
            : <img src={card.qrDataUrl} alt="" style={{ width: '100%', height: '100%' }} />}
        </div>
      </div>
      <div className="lg-card-abs lg-card-bold" style={{ left: u(1289), top: u(643), width: u(284), height: u(85), borderRadius: u(30), background: palette.button, color: palette.buttonInk, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: u(27), whiteSpace: 'nowrap' }}>{t('voucher.scan_label')}</div>
      {card.preview && <div className="lg-card-abs" style={{ left: u(1289), top: u(752), width: u(284), textAlign: 'center', fontSize: u(26), color: '#8a8580' }}>{t('voucher.demo_qr')}</div>}
    </>
  );
}

function InfoBar({ card, palette, mode, t, origin }) {
  const sentence = t(card.type === 'value' ? 'voucher.conditions' : 'voucher.offer_conditions', { business_name: card.businessName });
  const staticLine = card.termsPath ? t('voucher.static_note', { url: `${(origin ?? '').replace(/^https?:\/\//, '')}${card.termsPath}` }) : null;
  return (
    <div className="lg-card-abs" style={{ left: u(52), top: u(866), width: u(1496), height: u(122), borderRadius: u(26), background: palette.tint, display: 'flex', alignItems: 'center', gap: u(34), padding: `0 ${u(30)}`, boxSizing: 'border-box' }}>
      <span className="lg-card-serif" style={{ fontSize: u(50), color: palette.heading, flex: 'none' }}>i</span>
      <div style={{ fontSize: u(mode === 'static' ? 27 : 29), lineHeight: 1.26, color: '#33312e', minWidth: 0 }}>
        {mode === 'static' && staticLine ? <>{sentence}<br /><span className="lg-card-bold" style={{ color: palette.heading, wordBreak: 'break-all' }}>{staticLine}</span></> : <>
          {sentence}{' '}
          {card.termsPath
            ? <Link href={card.termsPath} className="lg-card-bold" style={{ color: palette.heading, textDecoration: 'underline', pointerEvents: 'auto' }}>{t('voucher.terms_link')}</Link>
            : <span className="lg-card-bold" style={{ color: palette.heading }}>{t('voucher.terms_link')}</span>}
        </>}
      </div>
    </div>
  );
}

export function VoucherCardBack({ card, locale = 'nl', mode = 'live', origin, className, 'aria-label': ariaLabel }) {
  const palette = paletteFor(card.theme);
  const t = voucherCopy(locale);
  // One line whenever it fits; two lines must stay small enough to clear the city line below.
  const oneLine = fitText(card.businessName, { maxWidth: 520, maxLines: 1, maxSize: 62, minSize: 44, charWidth: 0.47 });
  const name = oneLine.lines.length === 1 && oneLine.size >= 44 ? oneLine : fitText(card.businessName, { maxWidth: 520, maxLines: 2, maxSize: 44, minSize: 24, charWidth: 0.5 });
  const city = fitText(card.city, { maxWidth: 520, maxLines: 1, maxSize: 33, minSize: 18, charWidth: 0.78 });
  const nameTwoLines = name.lines.length > 1;
  const typeLabel = card.type === 'value' ? t('voucher.value_type') : t('voucher.offer_type');
  const bullets = card.type === 'value'
    ? [t('voucher.spend', { business_name: card.businessName }), t('voucher.partial'), t('voucher.balance'), t('voucher.extra'), t('voucher.no_cash'), t('voucher.validity'), t('voucher.show_code')]
    : [t('voucher.offer_for', { gift_title: card.title, business_name: card.businessName }), t('voucher.once'), t('voucher.show_code'), t('voucher.booking'), t('voucher.extra_orders'), t('voucher.no_cash'), t('voucher.valid_until_note')];
  const giftId = card.preview ? t('voucher.id_placeholder') : (card.giftId ?? '—');
  const giftCode = card.preview ? t('voucher.code_placeholder') : (card.giftCode ?? '—');

  return (
    <div className={`lg-card ${className ?? ''}`} role="img" aria-label={ariaLabel ?? t('voucher.back_alt', { business_name: card.businessName })}>
      <div className="lg-card-surface" style={{ background: '#fbf9f6' }}>
        <div className="lg-card-abs" style={{ left: 0, top: 0, right: 0, height: u(208), background: palette.header }} />
        <BowEmblem fill={palette.emblem} className="lg-card-abs" style={{ left: u(54), top: u(50), width: u(110) }} />
        <div className="lg-card-abs lg-card-bold" style={{ left: u(188), top: u(82), fontSize: u(62), letterSpacing: '-0.01em', color: palette.headerInk, whiteSpace: 'nowrap' }}>LOCAL GIFTS</div>
        <div className="lg-card-abs" style={{ left: u(686), top: u(77), width: u(5), height: u(78), background: '#d6a53a' }} />
        <div className="lg-card-abs" style={{ left: u(746), top: u(86), fontSize: u(52), letterSpacing: '0.13em', color: palette.headerInk, whiteSpace: 'nowrap' }}>{typeLabel}</div>
        <div className="lg-card-abs" style={{ left: u(58), right: u(24), top: u(226), height: u(3), background: palette.rule }} />

        <div className="lg-card-abs lg-card-serif" style={{ left: u(68), top: u(nameTwoLines ? 262 : 272), fontSize: u(name.size), lineHeight: 1.05, color: '#2b2a28' }}>
          {name.lines.map((line) => <div key={line} style={{ whiteSpace: 'nowrap' }}>{line}</div>)}
        </div>
        {card.city && <div className="lg-card-abs" style={{ left: u(70), top: u(366), fontSize: u(city.size), letterSpacing: '0.13em', color: '#6e6a65', whiteSpace: 'nowrap' }}>{card.city.toUpperCase()}</div>}
        <div className="lg-card-abs" style={{ left: u(67), top: u(424), width: u(505), height: u(3), background: palette.rule }} />
        <AmountBlock card={card} palette={palette} locale={locale} mode={mode} t={t} />
        <div className="lg-card-abs" style={{ left: u(67), top: u(622), width: u(505), height: u(2), background: '#d9d4cd' }} />
        <FactRow label={t('voucher.issued_label')} value={dateValue(card.issuedAt, card, t, 'issued')} top={642} />
        <FactRow label={t('voucher.valid_until_label')} value={dateValue(card.expiresAt, card, t, 'expiry')} top={696} />
        <FactRow label={t('voucher.id_label')} value={giftId} top={750} />
        <FactRow label={t('voucher.code_label')} value={giftCode} top={804} />

        <div className="lg-card-abs" style={{ left: u(626), top: u(280), width: u(2), height: u(550), background: '#dcd7d0' }} />
        <div className="lg-card-abs lg-card-bold" style={{ left: u(666), top: u(290), fontSize: u(47), color: palette.heading, whiteSpace: 'nowrap', letterSpacing: '-0.01em' }}>{t('voucher.how_title')}</div>
        {bullets.map((text, i) => {
          // Only the first line carries a business name or Gift title, so only it can run long: it wraps to two smaller lines, never clips.
          const line = fitText(text, { maxWidth: 545, maxLines: 2, maxSize: 31, minSize: 19, charWidth: 0.44, singleLineMin: 27 });
          return (
          <div key={text} className="lg-card-abs" style={{ left: u(666), top: u(380 + i * 54), width: u(590), height: u(44), display: 'flex', alignItems: 'center', gap: u(18) }}>
            <span style={{ flex: 'none', width: u(30), height: u(30), borderRadius: '50%', background: palette.check, color: palette.heading, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Check strokeWidth={3.2} style={{ width: u(21), height: u(21) }} aria-hidden="true" />
            </span>
            <span style={{ fontSize: u(line.size), lineHeight: 1.08, color: '#33312e' }}>{line.lines.map((l) => <span key={l} style={{ display: 'block', whiteSpace: 'nowrap' }}>{l}</span>)}</span>
          </div>
          );
        })}
        <div className="lg-card-abs" style={{ left: u(1266), top: u(280), width: u(2), height: u(550), background: '#dcd7d0' }} />
        <CodeBlock card={card} palette={palette} t={t} />
        <BowEmblem fill={palette.watermark} className="lg-card-abs" style={{ left: u(1320), top: u(770), width: u(240), opacity: 0.1 }} />
        <InfoBar card={card} palette={palette} mode={mode} t={t} origin={origin} />
      </div>
    </div>
  );
}
