import React from 'react';
import { Coins, Heart, Sparkles, Zap, PhoneCall, CalendarCheck, Ban } from 'lucide-react';
import '../styles/OrderBookModal.css';
import { useCmsPage } from '../hooks/useCms';

const ORDER_BENEFIT_ICONS = [Coins, Heart, Sparkles, Zap];
const BOOK_BENEFIT_ICONS = [PhoneCall, CalendarCheck, Heart, Ban];

// Shown before an Order/Book Direct CTA hands off to the venue's own external
// system — sets expectations (why it's worth it, what happens next) since we're
// about to leave the app. onConfirm runs the actual redirect (which itself may
// still show CtaWarningModal if the deal/location is outside its valid window).
const OrderBookModal = ({ type, locationName, phone, onClose, onConfirm }) => {
  const t = useCmsPage('order_book_modal');
  const isOrder = type === 'order';
  const icons = isOrder ? ORDER_BENEFIT_ICONS : BOOK_BENEFIT_ICONS;
  const benefits = isOrder
    ? [
        { Icon: icons[0], title: t('order.benefit_1_title', 'No commission'), desc: t('order.benefit_1_desc', 'You order directly with the venue') },
        { Icon: icons[1], title: t('order.benefit_2_title', 'Support local'), desc: t('order.benefit_2_desc', 'You support the local business') },
        { Icon: icons[2], title: t('order.benefit_3_title', 'Best experience'), desc: t('order.benefit_3_desc', 'Direct service and contact') },
        { Icon: icons[3], title: t('order.benefit_4_title', 'Fast and easy'), desc: t('order.benefit_4_desc', 'Order and pay on their platform') },
      ]
    : [
        { Icon: icons[0], title: t('book.benefit_1_title', 'Direct contact'), desc: t('book.benefit_1_desc', 'Book directly with the venue') },
        { Icon: icons[1], title: t('book.benefit_2_title', 'Best availability'), desc: t('book.benefit_2_desc', 'Always the latest availability') },
        { Icon: icons[2], title: t('book.benefit_3_title', 'Support local'), desc: t('book.benefit_3_desc', 'You support the local business') },
        { Icon: icons[3], title: t('book.benefit_4_title', 'No booking fees'), desc: t('book.benefit_4_desc', 'You book without extra costs') },
      ];
  const title = isOrder
    ? t('order.title_template', 'Order direct from {name}').replace('{name}', locationName)
    : t('book.title_template', 'Book direct at {name}').replace('{name}', locationName);
  const ctaLabel = isOrder ? t('order.cta_label', 'Go to order page') : t('book.cta_label', 'Go to booking page');
  const footer = isOrder
    ? t('order.footer', "You will be redirected to the venue's own ordering system.")
    : t('book.footer', "You will be redirected to the venue's own booking system.");

  return (
    <div className="lc-obm-backdrop" onClick={onClose}>
      <div className="lc-obm-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="lc-obm-header">
          <div className="lc-obm-handle" />
          <h2 className="lc-obm-title">{title}</h2>
        </div>

        <div className="lc-obm-body">
          <div className="lc-obm-list">
            {benefits.map(({ Icon, title: rowTitle, desc }, i) => (
              <div className="lc-obm-row" key={i}>
                <span className="lc-obm-row-icon"><Icon size={17} strokeWidth={2} /></span>
                <div className="lc-obm-row-text">
                  <span className="lc-obm-row-title">{rowTitle}</span>
                  <span className="lc-obm-row-desc">{desc}</span>
                </div>
              </div>
            ))}
          </div>

          <button type="button" className="lc-obm-cta" onClick={onConfirm}>{ctaLabel}</button>
          {phone && (
            <a href={`tel:${phone}`} className="lc-obm-secondary">{t('call_venue_label', 'Call the venue')}</a>
          )}

          <p className="lc-obm-footer">{footer}</p>
        </div>
      </div>
    </div>
  );
};

export default OrderBookModal;
