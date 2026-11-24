import React from 'react';
import { Check, ChevronLeft, Clock3, Hash, Mail, MoreHorizontal, Phone, XCircle } from 'lucide-react';
import '../styles/LocationDetails.css';
import '../styles/CartPage.css';
import '../styles/CheckoutPage.css';
import '../styles/TrackOrderPage.css';
import { useCmsPage } from '../hooks/useCms';
import { useLocale } from '../context/LocaleContext';
import { useContactModal } from '../context/ContactModalContext';
import { useOrder } from '../hooks/useOrders';
import BenefitImage from '../components/BenefitImage';
import Skeleton from '../components/Skeleton';
import { formatPrice } from '../utils/formatPrice';

// Shared happy-path progression — the 4th step is swapped for the
// channel-specific "ready" status below (out_for_delivery / ready_for_dine_in),
// pickup keeps ready_for_pickup as-is.
const STEPS = ['placed', 'accepted', 'preparing', 'ready_for_pickup', 'completed'];

function stepsFor(method) {
  if (method === 'delivery') {
    return STEPS.map((s) => (s === 'ready_for_pickup' ? 'out_for_delivery' : s));
  }
  if (method === 'dine_in') {
    return STEPS.map((s) => (s === 'ready_for_pickup' ? 'ready_for_dine_in' : s));
  }
  return STEPS;
}

// `orders` has no human-readable order number — this is just a short,
// stable label derived from the row's own id, not a real sequence number.
function shortOrderCode(id) {
  return id ? `LC-${id.replace(/-/g, '').slice(-4).toUpperCase()}` : '';
}

function formatTime(iso, locale) {
  if (!iso) return null;
  return new Date(iso).toLocaleTimeString(locale === 'nl' ? 'nl-NL' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ISO timestamp + a minutes offset, formatted as a locale clock time —
// used to project "please arrive by" from the moment an order entered
// `preparing` (order.updated_at) plus the location's dine-in prep time.
function formatTimePlusMinutes(iso, minutes, locale) {
  if (!iso || minutes == null) return null;
  const target = new Date(new Date(iso).getTime() + minutes * 60000);
  return formatTime(target.toISOString(), locale);
}

const TrackOrderPage = ({ orderId, onNavigate }) => {
  const t = useCmsPage('track_order');
  const { locale } = useLocale();
  const { open: openContactModal } = useContactModal();
  const { data: order, isLoading } = useOrder(orderId);

  const STATUS_META = {
    awaiting_payment: { label: t('status_awaiting_payment', 'Awaiting payment') },
    placed: { label: t('status_placed', 'Order received'), desc: t('status_placed_desc', 'Waiting for the Location to confirm your order.') },
    accepted: { label: t('status_accepted', 'Order accepted'), desc: t('status_accepted_desc', 'The Location is getting started on your order.') },
    preparing: { label: t('status_preparing', 'Preparing your order'), desc: t('status_preparing_desc', "It's being prepared right now.") },
    ready_for_pickup: { label: t('status_ready_for_pickup', 'Ready for pickup'), desc: t('status_ready_for_pickup_desc', 'Your order is ready to collect.') },
    out_for_delivery: { label: t('status_out_for_delivery', 'Out for delivery'), desc: t('status_out_for_delivery_desc', 'Your order is on its way.') },
    ready_for_dine_in: { label: t('status_ready_for_dine_in', 'Ready to serve'), desc: t('status_ready_for_dine_in_desc', 'Your order is ready and on its way to your table.') },
    completed: { label: t('status_completed', 'Completed'), desc: t('status_completed_desc', 'Enjoy!') },
    declined: { label: t('status_declined', 'Order declined'), desc: t('status_declined_desc', 'The Location was unable to accept this order. You have been fully refunded.') },
    payment_failed: { label: t('status_payment_failed', 'Payment failed') },
  };

  const FULFILMENT_LABELS = {
    delivery: t('delivery_label', 'Delivery'),
    dine_in: t('dine_in_label', 'On Location'),
    pickup: t('pickup_label', 'Pickup'),
  };

  const goBack = () => (window.history.length > 1 ? window.history.back() : onNavigate('dashboard'));

  if (isLoading) {
    return (
      <main className="lc-cart-page">
        <div className="lc-cart-header">
          <div className="lc-cart-header-left">
            <button type="button" className="lc-cart-back" onClick={goBack} aria-label="Back">
              <ChevronLeft size={22} strokeWidth={2.2} />
            </button>
            <h1 className="lc-cart-title">{t('title', 'Track order')}</h1>
          </div>
        </div>
        <div className="lc-cart-items-card">
          <Skeleton w="60%" h={18} r={4} style={{ marginBottom: 12 }} />
          <Skeleton w="100%" h={14} r={4} />
        </div>
      </main>
    );
  }

  if (!order) {
    return (
      <main className="lc-cart-page">
        <div className="lc-cart-header">
          <div className="lc-cart-header-left">
            <button type="button" className="lc-cart-back" onClick={goBack} aria-label="Back">
              <ChevronLeft size={22} strokeWidth={2.2} />
            </button>
            <h1 className="lc-cart-title">{t('title', 'Track order')}</h1>
          </div>
        </div>
        <div className="lc-cart-empty">
          <p>{t('not_found', "We couldn't find this order.")}</p>
          <button type="button" className="lc-cart-empty-cta" onClick={() => onNavigate('locations')}>
            {t('cta_browse', 'Browse the menu')}
          </button>
        </div>
      </main>
    );
  }

  const items = order.items ?? [];
  const totals = order.totals ?? {};
  const fulfilment = order.fulfilment ?? {};
  const location = order.location ?? {};
  const isDeclined = order.status === 'declined';
  const isCompleted = order.status === 'completed';
  const isInFlight = !['awaiting_payment', 'declined', 'payment_failed'].includes(order.status);
  const steps = stepsFor(fulfilment.method);
  const currentStepIndex = steps.indexOf(order.status);
  const meta = STATUS_META[order.status] ?? STATUS_META.placed;
  const etaTime = fulfilment.slot_time ? fulfilment.slot_time.slice(0, 5) : null;
  const phone = location.contact?.phone || null;
  const email = location.contact?.email || null;

  // Dine-in only, and only while the kitchen is actively on it — projected
  // from the moment the order entered `preparing` (order.updated_at, the
  // same timestamp the timeline below already reads) plus the location's
  // prep time snapshotted onto the order at checkout (see
  // cart.service.js#getCartDetails). Once the order moves past `preparing`
  // this stops being shown — "ready to serve" replaces it as the real signal.
  const arriveByTime =
    fulfilment.method === 'dine_in' && order.status === 'preparing'
      ? formatTimePlusMinutes(order.updated_at, fulfilment.prep_minutes, locale)
      : null;

  return (
    <main className="lc-cart-page">
      <div className="lc-cart-header">
        <div className="lc-cart-header-left">
          <button type="button" className="lc-cart-back" onClick={goBack} aria-label="Back">
            <ChevronLeft size={22} strokeWidth={2.2} />
          </button>
          <h1 className="lc-cart-title">{t('title', 'Track order')}</h1>
        </div>
        <button type="button" className="lc-cart-edit" aria-label="More options">
          <MoreHorizontal size={20} strokeWidth={2} />
        </button>
      </div>

      {isInFlight ? (
        <div className="lc-track-eta-card">
          <div>
            <p className="lc-track-order-no">{t('order_number_label', 'Order')} #{shortOrderCode(order.id)}</p>
            {etaTime ? (
              <>
                <p className="lc-track-eta-time">{etaTime}</p>
                <p className="lc-track-eta-label">{t('expected_around_label', 'Expected around')}</p>
              </>
            ) : (
              <p className="lc-track-eta-label">{meta.desc}</p>
            )}
          </div>
          <span className="lc-track-status-pill">{meta.label}</span>
        </div>
      ) : (
        <div className="lc-track-status-card">
          <span className={`lc-track-status-icon${isDeclined ? ' lc-track-status-icon--declined' : ''}`}>
            {isDeclined ? <XCircle size={26} strokeWidth={2} /> : <Clock3 size={26} strokeWidth={2} />}
          </span>
          <h2 className="lc-track-status-label">{meta.label}</h2>
          {meta.desc && <p className="lc-track-status-desc">{meta.desc}</p>}
        </div>
      )}

      {arriveByTime && (
        <div className="lc-track-arrival-banner">
          <Clock3 size={18} strokeWidth={2.2} />
          <span>
            <span className="lc-track-arrival-label">{t('dine_in_arrive_label', 'Please arrive by')}</span>
            <span className="lc-track-arrival-time">{arriveByTime}</span>
          </span>
        </div>
      )}

      {/* Vendor-assigned free text (see Business OS Orders board's Accept
          step) — shown as soon as it exists and stays visible for the rest
          of the in-flight order, not just during preparing like the arrival
          banner above. */}
      {fulfilment.method === 'dine_in' && isInFlight && order.table_number && (
        <div className="lc-track-arrival-banner">
          <Hash size={18} strokeWidth={2.2} />
          <span>
            <span className="lc-track-arrival-label">{t('table_number_banner_label', 'Your table')}</span>
            <span className="lc-track-arrival-time">{order.table_number}</span>
          </span>
        </div>
      )}

      {currentStepIndex >= 0 && (
        <div className="lc-track-timeline">
          {steps.map((step, i) => {
            const done = isCompleted || i < currentStepIndex;
            const isCurrent = !isCompleted && i === currentStepIndex;
            const isLast = i === steps.length - 1;
            const lineDone = isCompleted || i < currentStepIndex;

            let sub;
            if (done) {
              // Only the first (payment) and, for a completed order, the last
              // step have a real timestamp on the row — everything in
              // between only has the order's current status, not a full
              // per-step history, so it just reads "Completed" instead of a
              // made-up time.
              if (i === 0 && (order.paid_at || order.created_at)) {
                sub = formatTime(order.paid_at || order.created_at, locale);
              } else if (isCompleted && isLast && order.updated_at) {
                sub = formatTime(order.updated_at, locale);
              } else {
                sub = t('timeline_done', 'Completed');
              }
            } else if (isCurrent) {
              sub = t('timeline_current', 'Current status');
            } else if (isLast) {
              sub = t('timeline_final', 'Final status');
            } else if (i === currentStepIndex + 1) {
              sub = t('timeline_next', 'Next');
            } else {
              sub = '';
            }

            return (
              <div className="lc-track-timeline-row" key={step}>
                <div className="lc-track-timeline-dot-col">
                  <span
                    className={`lc-track-timeline-dot${done ? ' lc-track-timeline-dot--done' : isCurrent ? ' lc-track-timeline-dot--current' : ''}`}
                  >
                    {done && <Check size={13} strokeWidth={3} />}
                  </span>
                  {!isLast && <span className={`lc-track-timeline-line${lineDone ? ' lc-track-timeline-line--done' : ''}`} />}
                </div>
                <div className="lc-track-timeline-body">
                  <div className="lc-track-timeline-title-row">
                    <span className={`lc-track-timeline-title${!done && !isCurrent ? ' lc-track-timeline-title--future' : ''}`}>
                      {STATUS_META[step]?.label ?? step}
                    </span>
                    {isCurrent && <span className="lc-track-timeline-now">{t('timeline_now', 'Now')}</span>}
                  </div>
                  {sub && <p className="lc-track-timeline-sub">{sub}</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="lc-checkout-card">
        <div className="lc-checkout-card-header">
          <h2 className="lc-checkout-card-title">{t('summary_title', 'Order summary')}</h2>
          {totals.total != null && <span className="lc-checkout-card-title">{formatPrice(totals.total)}</span>}
        </div>
        <p className="lc-checkout-card-body">{items.map((item) => item.name).join(' · ')}</p>
        <p className="lc-checkout-card-sub">
          {FULFILMENT_LABELS[fulfilment.method] ?? t('pickup_label', 'Pickup')}
          {fulfilment.method === 'delivery' && fulfilment.address ? ` · ${fulfilment.address}` : ''}
          {fulfilment.method === 'dine_in' && fulfilment.party_size != null
            ? ` · ${t('party_size_summary', '{n} guests').replace('{n}', String(fulfilment.party_size))}`
            : ''}
        </p>
        {fulfilment.method === 'dine_in' && (
          <p className="lc-checkout-card-sub">
            {order.table_number
              ? t('table_number_label', 'Table {n}').replace('{n}', order.table_number)
              : t('table_number_pending', 'Table will be assigned when your order is accepted')}
          </p>
        )}
        {location.name && <p className="lc-checkout-card-sub">{location.name}</p>}
      </div>

      {items.length > 0 && (
        <div className="lc-cart-items-card">
          {items.map((item, i) => (
            <div className={`lc-cart-item${i === items.length - 1 ? ' lc-cart-item--last' : ''}`} key={item.id}>
              <div className="lc-cart-item-img-wrap">
                <BenefitImage src={item.image} alt={item.name} className="lc-cart-item-img" iconSize={20} />
              </div>
              <div className="lc-cart-item-body">
                <h3 className="lc-cart-item-name">{item.name}</h3>
                <p className="lc-cart-item-summary">{t('qty_label', 'Qty')} {item.quantity}</p>
              </div>
              <div className="lc-cart-item-right">
                <span className="lc-cart-item-price">{formatPrice(item.line_total)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="lc-track-actions">
        {phone && (
          <a href={`tel:${phone}`} className="lc-track-action-btn">
            <Phone size={15} strokeWidth={2} />
            {t('cta_call_location', 'Call location')}
          </a>
        )}
        {email && (
          <a href={`mailto:${email}`} className="lc-track-action-btn">
            <Mail size={15} strokeWidth={2} />
            {t('cta_email_location', 'Email location')}
          </a>
        )}
        <button type="button" className="lc-track-action-btn" onClick={openContactModal}>
          {t('cta_get_support', 'Get support')}
        </button>
      </div>

      {order.note && (
        <div className="lc-checkout-card">
          <div className="lc-checkout-card-header">
            <h2 className="lc-checkout-card-title">{t('note_label', 'Order note')}</h2>
          </div>
          <p className="lc-checkout-card-body">{order.note}</p>
        </div>
      )}

      {isInFlight && (
        <p className="lc-track-disclaimer">
          {t('disclaimer', "If the Location declines this order, you'll be fully refunded automatically.")}
        </p>
      )}
    </main>
  );
};

export default TrackOrderPage;
