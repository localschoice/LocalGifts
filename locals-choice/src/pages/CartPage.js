import React, { useLayoutEffect, useRef, useState, useEffect } from 'react';
import { ChevronLeft, Minus, Plus, Trash2 } from 'lucide-react';
import '../styles/LocationDetails.css';
import '../styles/CartPage.css';
import { useCmsPage } from '../hooks/useCms';
import { useLocale } from '../context/LocaleContext';
import { useMe } from '../hooks/useAuth';
import { useAuthModal } from '../context/AuthContext';
import { useCart, useUpdateCartItem, useRemoveCartItem, useSetCartBenefit } from '../hooks/useCart';
import BenefitImage from '../components/BenefitImage';
import CheckoutProgress from '../components/CheckoutProgress';
import FulfilmentStatusModal from '../components/FulfilmentStatusModal';
import Skeleton from '../components/Skeleton';
import { formatPrice } from '../utils/formatPrice';

// How long the qty stepper waits after the last tap before actually sending a
// PATCH — taps within this window just update local state instantly, coalescing
// into a single request so rapid clicks can't fire overlapping mutations whose
// responses could land out of order and clobber each other ("jumps up then down").
const QTY_DEBOUNCE_MS = 500;

function optionsSummary(item) {
  const names = (item.selected_options || []).flatMap((g) => g.option_names || []);
  if (names.length > 0) return names.join(' · ');
  return item.note || null;
}

const CartSkeleton = () => (
  <>
    <div className="lc-cart-items-card">
      {[0, 1, 2].map((i) => (
        <div className={`lc-cart-item${i === 2 ? ' lc-cart-item--last' : ''}`} key={i}>
          <Skeleton w={64} h={64} r={12} />
          <div className="lc-cart-item-body">
            <Skeleton w="60%" h={15} r={4} />
            <Skeleton w="40%" h={12} r={4} style={{ marginTop: 6 }} />
            <Skeleton w={84} h={26} r={999} style={{ marginTop: 8 }} />
          </div>
          <Skeleton w={48} h={15} r={4} />
        </div>
      ))}
    </div>
    <div className="lc-cart-totals-card">
      <Skeleton w="100%" h={16} r={4} style={{ marginBottom: 12 }} />
      <Skeleton w="100%" h={16} r={4} style={{ marginBottom: 12 }} />
      <Skeleton w="100%" h={20} r={4} />
    </div>
  </>
);

const CartPage = ({ slug, onNavigate }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [statusModal, setStatusModal] = useState(null); // 'closed' | null — busy doesn't block this step, only checkout does
  const { locale } = useLocale();
  const t = useCmsPage('cart');
  const { data: me } = useMe();
  const isLoggedIn = !!me;
  const { open: openAuthModal } = useAuthModal();

  const { data: cart, isLoading } = useCart(isLoggedIn ? slug : null, locale);
  const updateItem = useUpdateCartItem(slug, locale);
  const removeItem = useRemoveCartItem(slug, locale);
  const setBenefit = useSetCartBenefit(slug, locale);

  // itemId -> the target quantity taps have moved to but not yet committed —
  // this is what's shown on screen; it clears (falling back to the server value)
  // once the debounced commit for it settles. Mirrored into a ref so timers can
  // read the *current* target synchronously instead of a stale closure.
  const [pendingQty, setPendingQty] = useState({});
  const pendingQtyRef = useRef({});
  const timersRef = useRef({});
  // Only one in-flight request per item at a time — a second rapid change never
  // fires a second, overlapping mutation (whose response could resolve out of
  // order and clobber the first, which is what caused the glitching).
  const committingRef = useRef({});

  useEffect(() => () => {
    Object.values(timersRef.current).forEach(clearTimeout);
  }, []);

  useLayoutEffect(() => {
    document.body.classList.add('ld-mob-fullscreen');
    return () => document.body.classList.remove('ld-mob-fullscreen');
  }, []);

  const backToMenu = () => onNavigate('location-details', null, { slug });
  const goToFulfilment = () => onNavigate('location-fulfilment', null, { slug });
  const goToContact = () => onNavigate('location-contact', null, { slug });
  const goToCheckout = () => onNavigate('location-checkout', null, { slug });

  const setPending = (itemId, quantity) => {
    setPendingQty((prev) => {
      const next = { ...prev, [itemId]: quantity };
      pendingQtyRef.current = next;
      return next;
    });
  };

  const clearPending = (itemId) => {
    setPendingQty((prev) => {
      if (!(itemId in prev)) return prev;
      const { [itemId]: _omit, ...rest } = prev;
      pendingQtyRef.current = rest;
      return rest;
    });
  };

  const tryCommit = (item) => {
    delete timersRef.current[item.id];

    // Something for this item is already in flight — check back shortly instead
    // of firing a second overlapping request.
    if (committingRef.current[item.id]) {
      timersRef.current[item.id] = setTimeout(() => tryCommit(item), 150);
      return;
    }

    const quantity = pendingQtyRef.current[item.id];
    if (quantity == null) return;

    committingRef.current[item.id] = true;
    const onDone = () => {
      committingRef.current[item.id] = false;
      // Only drop the local value once nothing newer has been queued in the
      // meantime — otherwise this settling response would briefly reveal the
      // now-outdated server quantity before the next commit catches up.
      if (pendingQtyRef.current[item.id] === quantity) clearPending(item.id);
    };

    if (quantity < 1) {
      removeItem.mutate(item.id, { onSettled: onDone });
    } else {
      updateItem.mutate({ itemId: item.id, quantity }, { onSettled: onDone });
    }
  };

  const changeQty = (item, delta) => {
    const base = pendingQtyRef.current[item.id] ?? item.quantity;
    const next = base + delta;

    setPending(item.id, next);

    clearTimeout(timersRef.current[item.id]);
    timersRef.current[item.id] = setTimeout(() => tryCommit(item), QTY_DEBOUNCE_MS);
  };

  // Same "only one in flight, latest wins" serialization as the qty stepper —
  // switching rapidly between Benefit options fired one PATCH per click with no
  // ordering guarantee, so a slower/earlier response could land after a faster/
  // later one and flip the selection back. `undefined` = no local override, show
  // whatever the cart query says; a real value (including `null` for "No Benefit")
  // is the in-flight/queued target.
  const benefitPendingRef = useRef(undefined);
  const [pendingDealId, setPendingDealId] = useState(undefined);
  const benefitCommittingRef = useRef(false);
  const benefitQueuedRef = useRef(undefined);

  const setPendingBenefit = (dealId) => {
    benefitPendingRef.current = dealId;
    setPendingDealId(dealId);
  };

  const clearPendingBenefit = () => {
    benefitPendingRef.current = undefined;
    setPendingDealId(undefined);
  };

  const fireBenefit = (dealId) => {
    benefitCommittingRef.current = true;
    setBenefit.mutate(dealId, {
      onSettled: () => {
        benefitCommittingRef.current = false;
        if (benefitQueuedRef.current !== undefined) {
          const next = benefitQueuedRef.current;
          benefitQueuedRef.current = undefined;
          fireBenefit(next);
        } else if (benefitPendingRef.current === dealId) {
          clearPendingBenefit();
        }
      },
    });
  };

  const selectBenefit = (dealId) => {
    setPendingBenefit(dealId);
    if (benefitCommittingRef.current) {
      benefitQueuedRef.current = dealId;
      return;
    }
    fireBenefit(dealId);
  };

  if (!isLoggedIn) {
    return (
      <main className="lc-cart-page">
        <div className="lc-cart-header">
          <div className="lc-cart-header-left">
            <button type="button" className="lc-cart-back" onClick={backToMenu} aria-label="Back">
              <ChevronLeft size={22} strokeWidth={2.2} />
            </button>
            <h1 className="lc-cart-title">{t('title', 'Your cart')}</h1>
          </div>
        </div>
        <div className="lc-cart-empty">
          <p>{t('login_required', 'Log in to view your cart.')}</p>
          <button type="button" className="lc-cart-empty-cta" onClick={() => openAuthModal('login')}>
            {t('login_cta', 'Log in')}
          </button>
        </div>
      </main>
    );
  }

  const items = cart?.items ?? [];
  const eligibleBenefits = (cart?.eligible_benefits ?? []).filter((b) => b.eligible);
  const selectedDealId = pendingDealId !== undefined ? pendingDealId : cart?.selected_deal_id ?? null;
  const hasFulfilment = !!cart?.fulfilment?.method;
  const hasContact = !!cart?.contact?.name;
  const finalTotal = hasFulfilment ? cart.totals.total : cart?.totals?.total_before_fulfilment ?? 0;
  const fulfilmentStatus = cart?.fulfilment_status;
  const isClosed = !!fulfilmentStatus && !fulfilmentStatus.is_open;
  const isBusy = !!fulfilmentStatus?.busy_mode_active;

  // Each step's own Continue button always returns here — this page decides
  // which unbuilt step comes next, so building them one at a time (fulfilment,
  // then contact, then checkout) never needs this component rewritten each time.
  const handlePrimaryCta = () => {
    // Orders aren't accepted at all right now — don't let the customer walk
    // through fulfilment/contact just to hit the same wall at checkout.
    if (isClosed) return setStatusModal('closed');
    if (!hasFulfilment) return goToFulfilment();
    if (!hasContact) return goToContact();
    return goToCheckout();
  };
  const primaryCtaLabel = t('continue_cta', 'Continue');
  const pendingSubtotalDelta = items.reduce((sum, item) => {
    if (!(item.id in pendingQty)) return sum;
    return sum + (pendingQty[item.id] - item.quantity) * item.unit_price;
  }, 0);

  return (
    <main className="lc-cart-page">
      <div className="lc-cart-header">
        <div className="lc-cart-header-left">
          <button type="button" className="lc-cart-back" onClick={backToMenu} aria-label="Back">
            <ChevronLeft size={22} strokeWidth={2.2} />
          </button>
          <h1 className="lc-cart-title">{t('title', 'Your cart')}</h1>
        </div>
        {items.length > 0 && (
          <button type="button" className="lc-cart-edit" onClick={() => setIsEditing((e) => !e)}>
            {isEditing ? t('done_label', 'Done') : t('edit_label', 'Edit')}
          </button>
        )}
      </div>

      <CheckoutProgress
        currentIndex={0}
        slug={slug}
        onNavigate={onNavigate}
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

      {isLoading ? (
        <CartSkeleton />
      ) : items.length === 0 ? (
        <div className="lc-cart-empty">
          <p>{t('empty_desc', 'Your cart is empty.')}</p>
          <button type="button" className="lc-cart-empty-cta" onClick={() => onNavigate('locations')}>
            {t('browse_menu_label', 'Browse the menu')}
          </button>
        </div>
      ) : (
        <>
          <div className="lc-cart-items-card">
            {items.map((item, i) => {
              const displayQty = pendingQty[item.id] ?? item.quantity;
              const displayLineTotal = item.id in pendingQty ? item.unit_price * displayQty : item.line_total;
              return (
                <div className={`lc-cart-item${i === items.length - 1 ? ' lc-cart-item--last' : ''}`} key={item.id}>
                  <div className="lc-cart-item-img-wrap">
                    <BenefitImage src={item.image} alt={item.name} className="lc-cart-item-img" iconSize={20} />
                  </div>
                  <div className="lc-cart-item-body">
                    <h3 className="lc-cart-item-name">{item.name}</h3>
                    {optionsSummary(item) && <p className="lc-cart-item-summary">{optionsSummary(item)}</p>}
                    {!item.offer_available && (
                      <p className="lc-cart-item-warning">{t('unavailable_warning', 'No longer available')}</p>
                    )}
                    <div className="lc-cart-item-qty">
                      <button
                        type="button"
                        onClick={() => changeQty(item, -1)}
                        aria-label={displayQty <= 1 ? `Remove ${item.name}` : 'Decrease quantity'}
                      >
                        {displayQty <= 1 ? <Trash2 size={13} strokeWidth={2.5} /> : <Minus size={13} strokeWidth={2.5} />}
                      </button>
                      <span>{displayQty}</span>
                      <button type="button" onClick={() => changeQty(item, 1)} aria-label="Increase quantity">
                        <Plus size={13} strokeWidth={2.5} />
                      </button>
                    </div>
                  </div>
                  <div className="lc-cart-item-right">
                    <span className="lc-cart-item-price">{formatPrice(displayLineTotal)}</span>
                    {isEditing && (
                      <button type="button" className="lc-cart-item-remove" onClick={() => removeItem.mutate(item.id)} aria-label={`Remove ${item.name}`}>
                        <Trash2 size={16} strokeWidth={2} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {eligibleBenefits.length > 0 && (
            <div className="lc-cart-benefit-card">
              <div className="lc-cart-benefit-header">
                <h2 className="lc-cart-benefit-title-main">{t('benefit_title', 'Choose a Benefit')}</h2>
                <span className="lc-cart-benefit-max">{t('benefit_max_label', 'Maximum 1')}</span>
              </div>

              {eligibleBenefits.map((b) => {
                const selected = selectedDealId === b.deal_id;
                return (
                  <button
                    type="button"
                    key={b.deal_id}
                    className={`lc-cart-benefit-option${selected ? ' lc-cart-benefit-option--selected' : ''}`}
                    onClick={() => selectBenefit(b.deal_id)}
                  >
                    <span className="lc-cart-benefit-text">
                      <span className="lc-cart-benefit-option-title">{b.title}</span>
                      <span className="lc-cart-benefit-sub">
                        {t('eligible_now_label', 'Eligible now')} · {t('saves_label', 'saves')} {formatPrice(b.savings)}
                      </span>
                    </span>
                    <span className="lc-cart-benefit-radio">{selected && <span className="lc-cart-benefit-radio-dot" />}</span>
                  </button>
                );
              })}

              <button
                type="button"
                className={`lc-cart-benefit-option${!selectedDealId ? ' lc-cart-benefit-option--selected' : ''}`}
                onClick={() => selectBenefit(null)}
              >
                <span className="lc-cart-benefit-text">
                  <span className="lc-cart-benefit-option-title lc-cart-benefit-option-title--muted">{t('no_benefit_label', 'No Benefit')}</span>
                  <span className="lc-cart-benefit-sub">{t('no_benefit_desc', 'Continue without a Benefit')}</span>
                </span>
                <span className="lc-cart-benefit-radio">{!selectedDealId && <span className="lc-cart-benefit-radio-dot" />}</span>
              </button>
            </div>
          )}

          <div className="lc-cart-footer">
            <button
              type="button"
              className={`lc-cart-checkout-btn${isClosed ? ' lc-cart-checkout-btn--closed' : ''}`}
              aria-disabled={isClosed}
              onClick={handlePrimaryCta}
            >
              {primaryCtaLabel} · {formatPrice(finalTotal + pendingSubtotalDelta)}
            </button>
          </div>
        </>
      )}

      {statusModal && (
        <FulfilmentStatusModal variant={statusModal} onClose={() => setStatusModal(null)} />
      )}
    </main>
  );
};

export default CartPage;
