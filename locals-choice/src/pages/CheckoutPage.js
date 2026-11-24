import React, { useLayoutEffect, useState } from 'react';
import { ChevronLeft, MoreHorizontal, AlertCircle, Trash2 } from 'lucide-react';
import '../styles/LocationDetails.css';
import '../styles/CartPage.css';
import '../styles/FulfilmentPage.css';
import '../styles/CheckoutPage.css';
import { useCmsPage } from '../hooks/useCms';
import { useLocale } from '../context/LocaleContext';
import { useMe } from '../hooks/useAuth';
import { useAuthModal } from '../context/AuthContext';
import { useLocationBySlug } from '../hooks/useLocations';
import { useCart, useCheckoutCart, useRemoveCartItem } from '../hooks/useCart';
import CheckoutProgress from '../components/CheckoutProgress';
import FulfilmentStatusModal from '../components/FulfilmentStatusModal';
import Skeleton from '../components/Skeleton';
import { formatPrice } from '../utils/formatPrice';

// Same per-item channel gate as FulfilmentPage.js — kept in sync there since
// a cart's items are chosen before fulfilment is picked, so either step can
// be where a dine-in-only/pickup-only/delivery-only item first collides
// with the customer's chosen method.
const CHANNEL_FIELD_BY_METHOD = {
  pickup: 'pickup_available',
  delivery: 'delivery_available',
  dine_in: 'dine_in_available',
};

// slot_time ("18:15:00") + a minutes offset, wrapped back to "HH:MM" wall
// clock. Good enough for the couple-hour ranges these ETAs live in — doesn't
// bother carrying a day rollover, same as the rest of this page treats
// slot_time as same-day only.
function addMinutesToTime(time, minutes) {
  const [h, m] = String(time).split(':').map(Number);
  const total = (h * 60 + m + minutes + 1440) % 1440;
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

// Card-shaped placeholders standing in for fulfilment/contact/payment/note/
// totals while the cart is still loading — same card classes as the real
// content so nothing reflows once it swaps in.
const CheckoutSkeleton = () => (
  <>
    <div className="lc-checkout-card">
      <Skeleton w="40%" h={17} r={4} style={{ marginBottom: 10 }} />
      <Skeleton w="65%" h={13} r={4} style={{ marginBottom: 6 }} />
      <Skeleton w="45%" h={13} r={4} />
    </div>
    <div className="lc-checkout-card">
      <Skeleton w="45%" h={17} r={4} style={{ marginBottom: 10 }} />
      <Skeleton w="55%" h={13} r={4} style={{ marginBottom: 6 }} />
      <Skeleton w="40%" h={13} r={4} />
    </div>
    <div className="lc-checkout-card">
      <Skeleton w="40%" h={17} r={4} style={{ marginBottom: 10 }} />
      <Skeleton w="100%" h={36} r={10} />
    </div>
    <div className="lc-checkout-note-wrap">
      <Skeleton w="100%" h={72} r={12} />
    </div>
    <div className="lc-cart-totals-card">
      <Skeleton w="100%" h={16} r={4} style={{ marginBottom: 12 }} />
      <Skeleton w="100%" h={16} r={4} style={{ marginBottom: 12 }} />
      <Skeleton w="100%" h={20} r={4} />
    </div>
  </>
);

const CheckoutPage = ({ slug, onNavigate }) => {
  const { locale } = useLocale();
  const t = useCmsPage('checkout');
  const { data: me } = useMe();
  const isLoggedIn = !!me;
  const { open: openAuthModal } = useAuthModal();
  const backToCart = () => onNavigate('location-cart', null, { slug });
  // Editing from checkout should drop the customer back on checkout once
  // they hit Continue, not all the way back at the cart page.
  const goToFulfilment = () => onNavigate('location-fulfilment', null, { slug, returnTo: 'checkout' });
  const goToContact = () => onNavigate('location-contact', null, { slug, returnTo: 'checkout' });

  const { data: location } = useLocationBySlug(slug, locale);
  const { data: cart, isLoading: cartLoading } = useCart(isLoggedIn ? slug : null, locale);
  const checkoutCart = useCheckoutCart(slug, locale);
  const removeItem = useRemoveCartItem(slug, locale);

  const [note, setNote] = useState('');
  const [statusModal, setStatusModal] = useState(null); // 'closed' | 'busy' | null

  useLayoutEffect(() => {
    document.body.classList.add('ld-mob-fullscreen');
    return () => document.body.classList.remove('ld-mob-fullscreen');
  }, []);

  if (!isLoggedIn) {
    return (
      <main className="lc-cart-page">
        <div className="lc-cart-header">
          <div className="lc-cart-header-left">
            <button type="button" className="lc-cart-back" onClick={backToCart} aria-label="Back">
              <ChevronLeft size={22} strokeWidth={2.2} />
            </button>
            <h1 className="lc-cart-title">{t('title', 'Checkout')}</h1>
          </div>
        </div>
        <div className="lc-cart-empty">
          <p>{t('login_required', 'Log in to continue.')}</p>
          <button type="button" className="lc-cart-empty-cta" onClick={() => openAuthModal('login')}>
            {t('login_cta', 'Log in')}
          </button>
        </div>
      </main>
    );
  }

  const fulfilment = cart?.fulfilment;
  const contact = cart?.contact;
  const totals = cart?.totals;
  const freeDelivery = cart?.free_delivery;
  const hasFulfilment = !!fulfilment?.method;
  const hasContact = !!contact?.name;

  const FULFILMENT_TITLES = {
    delivery: t('delivery_label', 'Delivery'),
    dine_in: t('dine_in_label', 'On Location'),
    pickup: t('pickup_label', 'Pickup'),
  };

  const channelField = CHANNEL_FIELD_BY_METHOD[fulfilment?.method];
  const ineligibleItems = channelField
    ? (cart?.items ?? []).filter((item) => !item[channelField])
    : [];

  // Guard against reaching this page directly (deep link, back/forward nav)
  // before the earlier steps are actually done — send them to whichever one
  // is still missing instead of showing a checkout that can't submit.
  if (cart && !hasFulfilment) {
    goToFulfilment();
    return null;
  }
  if (cart && !hasContact) {
    goToContact();
    return null;
  }

  // apiFetch only reads `data.message` for err.message, but this endpoint's
  // error responses are `{ error: "<code>" }` with no `message` field — map
  // the codes the checkout brief defined to copy, and send the customer back
  // to whichever step is actually wrong instead of leaving them stuck here.
  const checkoutErrorCode = checkoutCart.error?.data?.error;
  const checkoutErrorMessage = {
    cart_empty: t('err_cart_empty', 'Your cart is empty.'),
    fulfilment_required: t('err_fulfilment_required', 'Please choose pickup or delivery first.'),
    contact_required: t('err_contact_required', 'Please add your contact details first.'),
    invalid_slot: t('err_invalid_slot', 'That time slot is no longer available — please pick another.'),
    outside_delivery_area: t('err_outside_delivery_area', 'This address is no longer in the delivery area.'),
    payment_provider_error: t('err_payment_provider', 'Payment could not be started — please try again.'),
    orders_closed: t('err_orders_closed', 'This location is not accepting orders right now.'),
    items_not_available_for_method: t('err_items_not_available', 'Some items in your cart are not available for this fulfilment method — remove them below.'),
  }[checkoutErrorCode] ?? checkoutCart.error?.message;

  const fulfilmentStatus = cart?.fulfilment_status;
  const isClosed = !!fulfilmentStatus && !fulfilmentStatus.is_open;
  const isBusy = !!fulfilmentStatus?.busy_mode_active;

  const handlePay = () => {
    if (checkoutCart.isPending) return;
    checkoutCart.mutate({ note: note.trim() || undefined }, {
      onError: (err) => {
        const code = err?.data?.error;
        if (code === 'fulfilment_required' || code === 'invalid_slot' || code === 'outside_delivery_area') {
          goToFulfilment();
        } else if (code === 'contact_required') {
          goToContact();
        } else if (code === 'cart_empty') {
          backToCart();
        } else if (code === 'orders_closed') {
          setStatusModal('closed');
        }
      },
    });
  };

  // The server enforces the same "is_open" check on submit (409 orders_closed)
  // regardless — these just save the customer a round trip and, for busy mode,
  // let them knowingly opt in before paying.
  const handlePayClick = () => {
    if (checkoutCart.isPending || ineligibleItems.length > 0) return;
    if (isClosed) return setStatusModal('closed');
    if (isBusy) return setStatusModal('busy');
    handlePay();
  };

  return (
    <main className="lc-cart-page">
      <div className="lc-cart-header">
        <div className="lc-cart-header-left">
          <button type="button" className="lc-cart-back" onClick={goToContact} aria-label="Back">
            <ChevronLeft size={22} strokeWidth={2.2} />
          </button>
          <h1 className="lc-cart-title">{t('title', 'Checkout')}</h1>
        </div>
        <button type="button" className="lc-cart-edit" aria-label="More options">
          <MoreHorizontal size={20} strokeWidth={2} />
        </button>
      </div>

      <CheckoutProgress
        currentIndex={3}
        slug={slug}
        onNavigate={onNavigate}
        navData={{ returnTo: 'checkout' }}
        hasFulfilment={hasFulfilment}
        hasContact={hasContact}
      />

      {isClosed && (
        <div className="lc-cart-status-tag lc-cart-status-tag--closed">
          <span className="lc-cart-status-tag-dot" />
          {t('status_closed_tag', "This location isn't accepting orders right now")}
        </div>
      )}
      {!isClosed && isBusy && (
        <div className="lc-cart-status-tag lc-cart-status-tag--busy">
          <span className="lc-cart-status-tag-dot" />
          {t('status_busy_tag', 'This location is busy — orders may take longer than usual')}
        </div>
      )}

      {cartLoading ? (
        <CheckoutSkeleton />
      ) : (
        <>
      {fulfilment && (
        <div className="lc-checkout-card">
          <div className="lc-checkout-card-header">
            <h2 className="lc-checkout-card-title">
              {FULFILMENT_TITLES[fulfilment.method] ?? t('pickup_label', 'Pickup')}
            </h2>
            <button type="button" className="lc-checkout-card-edit" onClick={goToFulfilment}>
              {t('edit_label', 'Edit')}
            </button>
          </div>
          <p className="lc-checkout-card-body">
            {fulfilment.slot_time?.slice(0, 5)}
            {fulfilment.method === 'delivery' && fulfilment.address ? ` · ${fulfilment.address}` : ''}
            {fulfilment.method === 'dine_in' && fulfilment.party_size != null
              ? ` · ${t('party_size_summary', '{n} guests').replace('{n}', String(fulfilment.party_size))}`
              : ''}
          </p>
          {fulfilment.method === 'delivery' && fulfilment.slot_time && fulfilment.estimated_delivery_minutes != null && (
            <p className="lc-checkout-card-sub">
              {t('arrival_estimate_label', 'Arrives around {window}').replace('{window}',
                fulfilment.estimated_delivery_max_minutes != null
                  ? `${addMinutesToTime(fulfilment.slot_time, fulfilment.estimated_delivery_minutes)}–${addMinutesToTime(fulfilment.slot_time, fulfilment.estimated_delivery_max_minutes)}`
                  : addMinutesToTime(fulfilment.slot_time, fulfilment.estimated_delivery_minutes))}
              {isBusy && ` · ${t('arrival_estimate_busy_note', "it's busy right now, so it may take a bit longer")}`}
            </p>
          )}
          {fulfilment.method === 'dine_in' && (
            <p className="lc-checkout-card-sub">
              {t('dine_in_table_note', 'Your table will be assigned once the venue accepts your order.')}
            </p>
          )}
          {location && <p className="lc-checkout-card-sub">{location.name}</p>}
        </div>
      )}

      {ineligibleItems.length > 0 && (
        <div className="lc-fulfil-mismatch-card">
          <div className="lc-fulfil-mismatch-header">
            <AlertCircle size={16} strokeWidth={2.2} />
            <p className="lc-fulfil-mismatch-title">
              {t('mismatch_title', "These items aren't available for {method} — remove them to continue").replace(
                '{method}',
                FULFILMENT_TITLES[fulfilment.method] ?? fulfilment.method,
              )}
            </p>
          </div>
          <ul className="lc-fulfil-mismatch-list">
            {ineligibleItems.map((item) => (
              <li key={item.id} className="lc-fulfil-mismatch-row">
                <span className="lc-fulfil-mismatch-name">{item.name}</span>
                <button
                  type="button"
                  className="lc-fulfil-mismatch-remove"
                  onClick={() => removeItem.mutate(item.id)}
                  disabled={removeItem.isPending}
                  aria-label={`${t('remove_label', 'Remove')} ${item.name}`}
                >
                  <Trash2 size={13} strokeWidth={2.2} />
                  {t('remove_label', 'Remove')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {contact && (
        <div className="lc-checkout-card">
          <div className="lc-checkout-card-header">
            <h2 className="lc-checkout-card-title">{t('contact_title', 'Contact details')}</h2>
            <button type="button" className="lc-checkout-card-edit" onClick={goToContact}>
              {t('edit_label', 'Edit')}
            </button>
          </div>
          <p className="lc-checkout-card-body">{contact.name} · {contact.phone}</p>
          <p className="lc-checkout-card-sub">{contact.email}</p>
        </div>
      )}

      <div className="lc-checkout-card">
        <div className="lc-checkout-card-header">
          <h2 className="lc-checkout-card-title">{t('payment_title', 'Payment method')}</h2>
          <button type="button" className="lc-checkout-card-edit" disabled>
            {t('change_label', 'Change')}
          </button>
        </div>
        <div className="lc-checkout-payment-row">
          <div>
            <p className="lc-checkout-card-body" style={{ marginBottom: 2 }}>iDEAL</p>
            <p className="lc-checkout-card-sub">{t('payment_sub', 'Secure payment through LOCALS CHOICE')}</p>
          </div>
          <span className="lc-checkout-payment-badge">iDEAL</span>
        </div>
      </div>

      <p className="lc-fulfil-card-label" style={{ margin: '0 16px 8px' }}>{t('note_label', 'Order note (optional)')}</p>
      <div className="lc-checkout-note-wrap">
        <textarea
          className="lc-checkout-note-input"
          placeholder={t('note_placeholder', 'Please call when you arrive.')}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      {totals && (
        <div className="lc-cart-totals-card">
          <div className="lc-cart-totals-row">
            <span>{t('items_label', 'Items')}</span>
            <span>{formatPrice(totals.subtotal)}</span>
          </div>
          {fulfilment?.method === 'delivery' && (
            <div className="lc-cart-totals-row">
              <span>{t('delivery_fee_label', 'Delivery')}</span>
              {/* Explicit "Free" rather than omitting the row entirely when
                  delivery_fee is 0 — a hidden line reads as "did they forget
                  to charge me?", not as "this order qualifies for free delivery". */}
              <span className={freeDelivery?.qualifies ? 'lc-cart-totals-value--free' : undefined}>
                {freeDelivery?.qualifies ? t('free_label', 'Free') : formatPrice(totals.delivery_fee)}
              </span>
            </div>
          )}
          <div className="lc-cart-totals-row">
            <span>{t('packaging_label', 'Packaging')}</span>
            <span>{formatPrice(totals.packaging_fee)}</span>
          </div>
          {totals.benefit_discount < 0 && (
            <div className="lc-cart-totals-row lc-cart-totals-row--discount">
              <span>{t('benefit_label', 'Benefit')}</span>
              <span>− {formatPrice(Math.abs(totals.benefit_discount))}</span>
            </div>
          )}
          <div className="lc-cart-totals-divider" />
          <div className="lc-cart-totals-row lc-cart-totals-row--total">
            <span>{t('total_label', 'Total')}</span>
            <span>{formatPrice(totals.total)}</span>
          </div>
        </div>
      )}

        </>
      )}

      <p className="lc-checkout-disclaimer">
        {t('disclaimer', 'Payment is completed first. The Location then accepts or declines the order. A decline triggers an automatic full refund to the original payment method.')}
      </p>

      <div className="lc-cart-footer">
        <button
          type="button"
          className={`lc-cart-checkout-btn${isClosed ? ' lc-cart-checkout-btn--closed' : ''}`}
          onClick={handlePayClick}
          aria-disabled={isClosed}
          disabled={checkoutCart.isPending || !totals || ineligibleItems.length > 0}
        >
          {checkoutCart.isPending
            ? t('paying_label', 'Redirecting…')
            : `${t('pay_cta', 'Pay and place order')} · ${formatPrice(totals?.total ?? 0)}`}
        </button>
        {checkoutCart.error && <p className="lc-fulfil-error">{checkoutErrorMessage}</p>}
      </div>

      {statusModal && (
        <FulfilmentStatusModal
          variant={statusModal}
          onClose={() => setStatusModal(null)}
          onContinue={() => {
            setStatusModal(null);
            handlePay();
          }}
        />
      )}
    </main>
  );
};

export default CheckoutPage;
