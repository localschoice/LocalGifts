import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, MoreHorizontal, CheckCircle2, AlertCircle, Clock3, Navigation, Loader2, X, Minus, Plus, Trash2 } from 'lucide-react';
import '../styles/LocationDetails.css';
import '../styles/CartPage.css';
import '../styles/FulfilmentPage.css';
import { useCmsPage } from '../hooks/useCms';
import { useLocale } from '../context/LocaleContext';
import { useMe } from '../hooks/useAuth';
import { useAuthModal } from '../context/AuthContext';
import { useLocationBySlug } from '../hooks/useLocations';
import { useCart, useSetCartFulfilment, useRemoveCartItem } from '../hooks/useCart';
import { useFulfilmentOptions } from '../hooks/useFulfilment';
import { useUserLocation } from '../hooks/useUserLocation';
import { useActiveAddress, useSetActiveAddress } from '../hooks/useAddress';
import { reverseGeocodeStructured, searchAddressStructured } from '../lib/geocoding';
import DeliveryPinPicker from '../components/DeliveryPinPicker';
import CheckoutProgress from '../components/CheckoutProgress';
import Skeleton from '../components/Skeleton';
import { formatPrice } from '../utils/formatPrice';

const QUICK_SLOT_COUNT = 5;

// Which per-item channel flag (see cart.service.js#mapCartItem) gates each
// fulfilment method — used to catch a cart that mixes e.g. a dine-in-only
// starter with a delivery-only main before the customer pays for something
// the Location can't actually fulfil that way.
const CHANNEL_FIELD_BY_METHOD = {
  pickup: 'pickup_available',
  delivery: 'delivery_available',
  dine_in: 'dine_in_available',
};

function slotDateFor(dateChoice) {
  const d = new Date();
  if (dateChoice === 'tomorrow') d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

function toMinutes(time) {
  const [h, m] = String(time).split(':').map(Number);
  return h * 60 + m;
}

// Reverse of toMinutes — a slot time ("14:00") plus a minutes offset,
// wrapped back to "HH:MM" wall clock. Same day only, same as the rest of
// this page treats slot times.
function addMinutesToTime(time, minutes) {
  const total = (toMinutes(time) + minutes + 1440) % 1440;
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

// Full scrollable list of every remaining slot — opened from the "Custom"
// button once there are more than the quick row can show. Unavailable slots
// (future real-capacity bookings) stay visible but disabled with a reason,
// instead of just vanishing, so the customer knows to pick a different time.
// Card + time-grid placeholder shown while `useFulfilmentOptions` is in
// flight — covers both the very first load (method unknown yet, so it
// guesses a generic card) and a deliberate method/date switch (method is
// known, so the card height matches what's about to render: tall for the
// delivery map, short for the dine-in party-size stepper, none for pickup).
const FulfilmentContentSkeleton = ({ method }) => (
  <>
    {method !== 'pickup' && (
      <div className="lc-fulfil-card">
        <Skeleton w="40%" h={13} r={4} style={{ marginBottom: 10 }} />
        <Skeleton w="100%" h={44} r={12} style={{ marginBottom: 12 }} />
        <Skeleton w="100%" h={method === 'delivery' ? 180 : 40} r={12} />
      </div>
    )}
    <div className="lc-fulfil-time-header">
      <Skeleton w={110} h={18} r={4} />
      <Skeleton w={70} h={16} r={4} />
    </div>
    <div className="lc-fulfil-slots-grid">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Skeleton key={i} w="100%" h={44} r={12} />
      ))}
    </div>
  </>
);

// Full-page placeholder for the very first load, before we know which
// methods this location even offers — the method toggle itself is a guess
// (three pills) since `options` (which drives the real buttons) isn't in yet.
const FulfilmentSkeleton = () => (
  <>
    <div className="lc-fulfil-method-toggle">
      <Skeleton w="100%" h={46} r={999} />
      <Skeleton w="100%" h={46} r={999} />
      <Skeleton w="100%" h={46} r={999} />
    </div>
    <FulfilmentContentSkeleton method={null} />
  </>
);

const SlotPickerSheet = ({ slots, selected, onSelect, onClose, t }) => (
  <div className="lc-fulfil-picker-backdrop" onClick={onClose}>
    <div className="lc-fulfil-picker-sheet" onClick={(e) => e.stopPropagation()}>
      <div className="lc-fulfil-picker-header">
        <h2 className="lc-fulfil-picker-title">{t('time_title', 'Choose a time')}</h2>
        <button type="button" className="lc-fulfil-picker-close" onClick={onClose} aria-label="Close">
          <X size={18} strokeWidth={2.5} />
        </button>
      </div>
      <div className="lc-fulfil-picker-list">
        {slots.map((slot) => (
          <button
            type="button"
            key={slot.time}
            className={`lc-fulfil-picker-row${selected === slot.time ? ' lc-fulfil-picker-row--selected' : ''}`}
            disabled={!slot.available}
            onClick={() => onSelect(slot.time)}
          >
            <span>{slot.time}</span>
            {!slot.available && <span className="lc-fulfil-picker-row-note">{t('slot_unavailable_label', 'Not available — pick another time')}</span>}
          </button>
        ))}
      </div>
    </div>
  </div>
);

const FulfilmentPage = ({ slug, onNavigate }) => {
  const { locale } = useLocale();
  const t = useCmsPage('fulfilment');
  const { data: me } = useMe();
  const isLoggedIn = !!me;
  const { open: openAuthModal } = useAuthModal();
  // Coming here from the checkout page's "Edit" link should return there on
  // Continue, instead of always dropping back to the cart page.
  const returnTo = new URLSearchParams(window.location.search).get('returnTo');
  const backDestination = returnTo === 'checkout' ? 'location-checkout' : 'location-cart';
  const backToCart = () => onNavigate(backDestination, null, { slug });

  const { data: location } = useLocationBySlug(slug, locale);
  const { coords: userCoords, request: requestUserLocation, locating: locatingUser } = useUserLocation();
  const { activeAddress } = useActiveAddress();
  const queryClient = useQueryClient();

  const [method, setMethod] = useState(null);
  // The one thing that actually goes to the API — everything else (address
  // text, postcode) is display/vendor-facing only, derived from this point.
  const [point, setPoint] = useState(null); // { lat, lng } | null
  const [address, setAddress] = useState('');
  const [postcode, setPostcode] = useState('');
  // Structured fields (street/houseNumber/city/countryCode) behind the flat
  // `address` text above — kept alongside it so a future "confirm this
  // address" step has real fields to show/edit, not just a display string.
  const [structuredAddress, setStructuredAddress] = useState(null);
  const [debouncedAddress, setDebouncedAddress] = useState('');
  // Suggestions being non-empty *is* "dropdown visible" — no separate open/closed
  // flag to fall out of sync with it.
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [dateChoice, setDateChoice] = useState('today');
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [showSlotPicker, setShowSlotPicker] = useState(false);
  const [slotFullNotice, setSlotFullNotice] = useState(false);
  // Dine-in only — how many guests. Defaults to 2, clamped to the
  // location's dine_in_max_guests_per_slot below once options load.
  const [partySize, setPartySize] = useState(2);
  const addressWrapRef = useRef(null);

  const { data: cart } = useCart(isLoggedIn ? slug : null, locale);
  const { data: options, isFetching: optionsFetching } = useFulfilmentOptions(slug, {
    method: method ?? undefined,
    lat: method === 'delivery' ? point?.lat : undefined,
    lng: method === 'delivery' ? point?.lng : undefined,
    date: dateChoice,
  });
  // Dine-in has its own slot list/capacity pool, independent of the shared
  // pickup+delivery `options.slots` — see fulfilment.service.js#getFulfilmentOptions.
  const slotsSource = method === 'dine_in' ? (options?.dine_in?.slots ?? []) : (options?.slots ?? []);
  const maxPartySize = options?.dine_in?.max_guests_per_slot ?? 20;
  const setFulfilment = useSetCartFulfilment(slug, locale);
  const removeItem = useRemoveCartItem(slug, locale);
  const setActiveAddress = useSetActiveAddress();

  // `options` briefly goes back to `undefined` every time its query key
  // changes (method, date, or delivery lat/lng) — react-query has no cached
  // data for a not-yet-visited combination. Track whether we've ever had a
  // response so the *first* load gets the full-page skeleton (method toggle
  // included), while later switches only skeleton the part that's actually
  // changing.
  const [hasLoadedOptionsOnce, setHasLoadedOptionsOnce] = useState(false);
  useEffect(() => {
    if (options && !hasLoadedOptionsOnce) setHasLoadedOptionsOnce(true);
  }, [options, hasLoadedOptionsOnce]);

  // Which methods this location offers doesn't change between fetches, but
  // `options` itself does (see above) — cache the last known availability so
  // the method toggle stays mounted and clickable through a method/date
  // switch instead of flickering away with the rest of the content.
  const lastAvailabilityRef = useRef(null);
  if (options) {
    lastAvailabilityRef.current = {
      pickup_available: options.pickup_available,
      delivery_available: options.delivery_available,
      dine_in_available: options.dine_in_available,
    };
  }
  const availability = options ?? lastAvailabilityRef.current;
  // Opt-in only, never automatic — a one-off delivery to somewhere other than
  // the customer's active address (a friend's place, an office, etc.) must
  // never silently overwrite it. Defaults to unchecked; only shown at all
  // when the picked point actually differs from the current active address.
  const [saveAsActive, setSaveAsActive] = useState(false);

  useLayoutEffect(() => {
    document.body.classList.add('ld-mob-fullscreen');
    return () => document.body.classList.remove('ld-mob-fullscreen');
  }, []);

  // Default to whichever channel this location actually offers, preferring
  // delivery — only runs once, before the customer has picked anything.
  useEffect(() => {
    if (method || !options) return;
    if (options.delivery_available) setMethod('delivery');
    else if (options.pickup_available) setMethod('pickup');
    else if (options.dine_in_available) setMethod('dine_in');
  }, [options, method]);

  // Keep the party-size stepper within the location's configured cap as
  // soon as options load or change (e.g. switching to a location with a
  // lower dine_in_max_guests_per_slot).
  useEffect(() => {
    if (method !== 'dine_in') return;
    const max = options?.dine_in?.max_guests_per_slot;
    if (max != null && partySize > max) setPartySize(max);
  }, [method, options, partySize]);

  // Editing an already-saved fulfilment (via the checkout/cart "Edit" link)
  // should reopen method/date/time exactly as they were submitted — runs once,
  // as soon as the cart's saved fulfilment shows up. The delivery *address*
  // deliberately isn't restored from here anymore (see the active-address
  // prefill below) — per product decision, the delivery address should always
  // reflect the customer's current active address on a fresh visit, not
  // whatever address an earlier, possibly stale, saved fulfilment had.
  const [fulfilmentPrefilled, setFulfilmentPrefilled] = useState(false);
  useEffect(() => {
    if (fulfilmentPrefilled) return;
    if (!cart?.fulfilment?.method) return;
    const saved = cart.fulfilment;
    setMethod(saved.method);
    setDateChoice(saved.slot_date === slotDateFor('today') ? 'today' : 'tomorrow');
    if (saved.slot_time) setSelectedSlot(saved.slot_time.slice(0, 5));
    if (saved.party_size) setPartySize(saved.party_size);
    setFulfilmentPrefilled(true);
  }, [cart, fulfilmentPrefilled]);

  // Prefill from the customer's confirmed active address (My LC) — always
  // wins over whatever address a previous session may have left on this
  // cart's saved fulfilment (see above), and only before the customer has
  // touched the pin themselves this visit. Coordinates only; source/
  // countryCode/etc. are needed later if this ever writes back to
  // /active-address, not for autofill itself.
  const appliedActiveAddressRef = useRef(null);
  useEffect(() => {
    if (method !== 'delivery' || point) return;
    if (!activeAddress?.confirmed || activeAddress.latitude == null || activeAddress.longitude == null) return;
    const marker = activeAddress.id ?? activeAddress.confirmedAt ?? activeAddress.formattedAddress;
    if (appliedActiveAddressRef.current === marker) return;
    appliedActiveAddressRef.current = marker;
    setPoint({ lat: activeAddress.latitude, lng: activeAddress.longitude });
    setAddress(activeAddress.formattedAddress || '');
    setPostcode(activeAddress.postalCode || '');
    setStructuredAddress(activeAddress);
  }, [method, point, activeAddress]);

  // If location permission was already granted (here or elsewhere in the app,
  // via the cached sessionStorage value useUserLocation reads on mount), drop
  // the pin there automatically — no typing, no fresh prompt. Only fires once,
  // before the customer has moved the pin themselves.
  const appliedUserCoordsRef = useRef(null);
  useEffect(() => {
    if (method !== 'delivery' || !userCoords || point) return;
    if (appliedUserCoordsRef.current === userCoords) return;
    appliedUserCoordsRef.current = userCoords;
    setPoint(userCoords);
    reverseGeocodeStructured(userCoords.lat, userCoords.lng).then((result) => {
      if (result) {
        setAddress(result.formattedAddress);
        setPostcode(result.postalCode || '');
        setStructuredAddress(result);
      }
    });
  }, [method, userCoords, point]);

  // Address is debounced so suggestions aren't re-fetched on every keystroke.
  useEffect(() => {
    const id = setTimeout(() => setDebouncedAddress(address.trim()), 350);
    return () => clearTimeout(id);
  }, [address]);

  // Typeahead — a convenience to jump the pin, nothing more. Picking a result
  // moves the pin to that point; free-typed text alone never sets `point`.
  useEffect(() => {
    if (method !== 'delivery' || debouncedAddress.length < 3) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    setSuggestionsLoading(true);
    searchAddressStructured(debouncedAddress).then((results) => {
      if (cancelled) return;
      setSuggestionsLoading(false);
      setSuggestions(results);
    });
    return () => { cancelled = true; };
  }, [debouncedAddress, method]);

  // Click-outside close, same pattern the header's dropdowns already use —
  // only ever clears the list on a genuine click elsewhere, never on a timer
  // or a blur event that could race a click on the list itself.
  useEffect(() => {
    if (suggestions.length === 0) return;
    const handler = (e) => {
      if (addressWrapRef.current && !addressWrapRef.current.contains(e.target)) {
        setSuggestions([]);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => {
      document.removeEventListener('mousedown', handler);
    };
  }, [suggestions.length]);

  const selectSuggestion = (hit) => {
    setAddress(hit.formattedAddress);
    setPostcode(hit.postalCode || '');
    setPoint({ lat: hit.latitude, lng: hit.longitude });
    setStructuredAddress(hit);
    setSuggestions([]);
  };

  // Dragging the pin is the ground-truth signal — always wins over whatever
  // text is currently in the address field.
  const handlePinDrag = (next) => {
    setPoint(next);
    reverseGeocodeStructured(next.lat, next.lng).then((result) => {
      if (result) {
        setAddress(result.formattedAddress);
        setPostcode(result.postalCode || '');
        setStructuredAddress(result);
      }
    });
  };

  // Explicit "use my location" tap — re-applies cached coords even if the
  // customer already moved the pin elsewhere, or requests permission fresh if
  // we don't have coords yet (useUserLocation no-ops a repeat request once
  // coords exist, so that case is handled by the effect above instead).
  const handleUseMyLocation = () => {
    if (userCoords) {
      setPoint(userCoords);
      reverseGeocodeStructured(userCoords.lat, userCoords.lng).then((result) => {
        if (result) {
          setAddress(result.formattedAddress);
          setPostcode(result.postalCode || '');
          setStructuredAddress(result);
        }
      });
    } else {
      requestUserLocation();
    }
  };

  // Keep the selection valid as the slot list changes (method/date switch, a
  // slot falling out of the window, the clock passing it by today, or someone
  // else filling it up) and default to the earliest still-available one
  // otherwise. Only *available* times ever get auto-selected — a full slot
  // can still be in the list (for context) but is never a valid pick.
  useEffect(() => {
    if (!options) return;
    const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();
    const future = slotsSource.filter(
      (s) => dateChoice !== 'today' || toMinutes(s.time) > nowMinutes
    );
    const availableTimes = future.filter((s) => s.available).map((s) => s.time);
    const earliest = availableTimes[0] ?? null;
    if (selectedSlot && !availableTimes.includes(selectedSlot)) {
      setSelectedSlot(earliest);
    } else if (!selectedSlot && earliest) {
      setSelectedSlot(earliest);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, dateChoice, method]);

  // A genuine user pick clears any stale "that one filled up" notice — but a
  // pick doesn't route through here when we clear the selection ourselves
  // after a slot_full response (see handleContinue), so the notice isn't
  // wiped out the instant it's shown.
  const pickSlot = (time) => {
    setSlotFullNotice(false);
    setSelectedSlot(time);
  };

  if (!isLoggedIn) {
    return (
      <main className="lc-cart-page">
        <div className="lc-cart-header">
          <div className="lc-cart-header-left">
            <button type="button" className="lc-cart-back" onClick={backToCart} aria-label="Back">
              <ChevronLeft size={22} strokeWidth={2.2} />
            </button>
            <h1 className="lc-cart-title">{t('title', 'Pickup or Delivery')}</h1>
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

  const hasFulfilment = !!cart?.fulfilment?.method;
  const hasContact = !!cart?.contact?.name;
  const fulfilmentStatus = cart?.fulfilment_status;
  const isClosed = !!fulfilmentStatus && !fulfilmentStatus.is_open;
  const isBusy = !!fulfilmentStatus?.busy_mode_active;
  const delivery = method === 'delivery' ? options?.delivery : null;
  const subtotal = cart?.totals?.subtotal ?? 0;
  const minimumReached = !delivery || subtotal >= delivery.minimum_order;
  // `delivery.free_delivery` is static config only (no subtotal exists yet
  // at the fulfilment-options endpoint) — qualification is computed here,
  // client-side, against the cart's own subtotal, same as minimumReached
  // above. The actual €0.00 charge is decided server-side again once
  // fulfilment is submitted (setFulfilment re-checks against the live cart).
  const freeDeliveryThreshold = delivery?.free_delivery?.enabled ? delivery.free_delivery.threshold : null;
  const qualifiesForFreeDelivery = freeDeliveryThreshold != null && subtotal >= freeDeliveryThreshold;
  // Map always shows a pin somewhere sensible (customer's point, else the
  // location itself) even before any interaction — but `point` (the value
  // actually sent to the API) stays null until that pin is genuinely theirs:
  // auto-applied cached geolocation, a dragged pin, or a picked suggestion.
  const mapCenter = point ?? location?.coordinates ?? null;

  // ~11m tolerance — a dragged pin rarely lands on the exact same float as a
  // stored coordinate even when it's genuinely "the same place". Only
  // offer the "save for future orders" checkbox when it's a real difference
  // (or there's no active address yet at all).
  const activeAddressMatches =
    !!activeAddress &&
    !!point &&
    Math.abs(activeAddress.latitude - point.lat) < 0.0005 &&
    Math.abs(activeAddress.longitude - point.lng) < 0.0005;
  const offerSaveAsActive = method === 'delivery' && !!point && !activeAddressMatches;

  // Cart items are added before the customer ever picks a fulfilment method
  // (menu → cart happens first), so a cart can end up mixing e.g. a
  // dine-in-only starter with a delivery-only main. Whichever method is
  // currently selected, flag any item that isn't actually offered on it —
  // these must be removed before Continue, not silently dropped at checkout.
  const channelField = CHANNEL_FIELD_BY_METHOD[method];
  const ineligibleItems = channelField
    ? (cart?.items ?? []).filter((item) => !item[channelField])
    : [];
  const METHOD_LABELS = {
    pickup: t('pickup_label', 'Pickup'),
    delivery: t('delivery_label', 'Delivery'),
    dine_in: t('dine_in_label', 'On Location'),
  };

  const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();
  // Full list (available + full) for this day/window — kept intact, not
  // filtered down, so the Custom sheet can still show full slots as context
  // (per the backend's own guidance: disable, don't hide).
  const futureSlots = slotsSource.filter(
    (s) => dateChoice !== 'today' || toMinutes(s.time) > nowMinutes
  );
  const availableFutureSlots = futureSlots.filter((s) => s.available);
  // The quick row only ever offers real, pickable times — no point burning one
  // of 5 slots on a disabled "full" button when an open one exists further down.
  const quickSlots = availableFutureSlots.slice(0, QUICK_SLOT_COUNT);
  const hasMoreSlots = availableFutureSlots.length > QUICK_SLOT_COUNT;
  const earliestAvailable = availableFutureSlots[0]?.time ?? null;
  const isFullyBooked = futureSlots.length > 0 && availableFutureSlots.length === 0;
  const isCustomSelection = !!selectedSlot && !quickSlots.some((s) => s.time === selectedSlot);
  // Purely a countdown to the earliest slot already in the response — the
  // backend has no separate "estimated wait" figure, this is just "now" vs
  // that clock time made human-readable.
  const waitMinutes = dateChoice === 'today' && earliestAvailable != null
    ? Math.max(0, toMinutes(earliestAvailable) - nowMinutes)
    : null;

  const canContinue = !!selectedSlot && ineligibleItems.length === 0 && (
    method === 'pickup' ||
    (method === 'dine_in' && partySize >= 1) ||
    (method === 'delivery' && !!point && delivery?.eligible === true && address.trim() && minimumReached)
  );

  // Continuing from here moves forward to the next step in the flow (Contact
  // details) — or, when opened via an "Edit" link from Checkout, straight
  // back to Checkout — never back to the cart page itself.
  const goNext = () => onNavigate(returnTo === 'checkout' ? 'location-checkout' : 'location-contact', null, { slug });

  const handleContinue = () => {
    if (!canContinue || setFulfilment.isPending) return;
    const body = {
      method,
      slot_date: slotDateFor(dateChoice),
      slot_time: selectedSlot,
    };
    if (method === 'delivery') {
      body.address = address.trim();
      body.lat = point.lat;
      body.lng = point.lng;
      if (postcode.trim()) body.postcode = postcode.trim();
    } else if (method === 'dine_in') {
      body.party_size = partySize;
    }
    setFulfilment.mutate(body, {
      onSuccess: () => {
        // Fire-and-forget: this is a secondary, opt-in action — its failure
        // should never block the order itself from proceeding.
        if (offerSaveAsActive && saveAsActive) {
          setActiveAddress.mutate(
            {
              source: 'manual',
              latitude: point.lat,
              longitude: point.lng,
              formattedAddress: address.trim(),
              street: structuredAddress?.street || '',
              houseNumber: structuredAddress?.houseNumber || '',
              addition: structuredAddress?.addition || null,
              postalCode: postcode.trim(),
              city: structuredAddress?.city || '',
              countryCode: (structuredAddress?.countryCode || '').toUpperCase(),
              confirmed: true,
              confirmedAt: new Date().toISOString(),
            },
            { onError: () => {} },
          );
        }
        goNext();
      },
      onError: (err) => {
        // Someone else took the slot between our GET and this submit — clear
        // the pick and force a fresh fulfilment-options fetch so the grid
        // reflects reality instead of the stale "available" it showed a
        // moment ago.
        if (err?.data?.error === 'slot_full') {
          setSlotFullNotice(true);
          setSelectedSlot(null);
          queryClient.invalidateQueries({ queryKey: ['fulfilmentOptions', slug] });
        }
      },
    });
  };

  return (
    <main className="lc-cart-page">
      <div className="lc-cart-header">
        <div className="lc-cart-header-left">
          <button type="button" className="lc-cart-back" onClick={backToCart} aria-label="Back">
            <ChevronLeft size={22} strokeWidth={2.2} />
          </button>
          <h1 className="lc-cart-title">{t('title', 'Pickup or Delivery')}</h1>
        </div>
        <button type="button" className="lc-cart-edit" aria-label="More options">
          <MoreHorizontal size={20} strokeWidth={2} />
        </button>
      </div>

      <CheckoutProgress
        currentIndex={1}
        slug={slug}
        onNavigate={onNavigate}
        navData={returnTo === 'checkout' ? { returnTo } : undefined}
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

      {!hasLoadedOptionsOnce ? (
        <FulfilmentSkeleton />
      ) : (
        <>
          {availability && (
            <div className="lc-fulfil-method-toggle">
              {availability.pickup_available && (
                <button
                  type="button"
                  className={`lc-fulfil-method-btn${method === 'pickup' ? ' lc-fulfil-method-btn--active' : ''}`}
                  onClick={() => setMethod('pickup')}
                >
                  {t('pickup_label', 'Pickup')}
                </button>
              )}
              {availability.delivery_available && (
                <button
                  type="button"
                  className={`lc-fulfil-method-btn${method === 'delivery' ? ' lc-fulfil-method-btn--active' : ''}`}
                  onClick={() => setMethod('delivery')}
                >
                  {t('delivery_label', 'Delivery')}
                </button>
              )}
              {availability.dine_in_available && (
                <button
                  type="button"
                  className={`lc-fulfil-method-btn${method === 'dine_in' ? ' lc-fulfil-method-btn--active' : ''}`}
                  onClick={() => setMethod('dine_in')}
                >
                  {t('dine_in_label', 'On Location')}
                </button>
              )}
            </div>
          )}

          {ineligibleItems.length > 0 && (
            <div className="lc-fulfil-mismatch-card">
              <div className="lc-fulfil-mismatch-header">
                <AlertCircle size={16} strokeWidth={2.2} />
                <p className="lc-fulfil-mismatch-title">
                  {t('mismatch_title', "These items aren't available for {method} — remove them to continue").replace(
                    '{method}',
                    METHOD_LABELS[method] ?? method,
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

          {!options ? (
            <FulfilmentContentSkeleton method={method} />
          ) : (
            <>
              {method === 'delivery' && (
        <div className="lc-fulfil-card">
          <p className="lc-fulfil-card-label">{t('address_label', 'Delivery address')}</p>

          <div className="lc-fulfil-address-wrap" ref={addressWrapRef}>
            <input
              type="text"
              className="lc-fulfil-input"
              placeholder={t('address_placeholder', 'Search an address to move the pin')}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              autoComplete="off"
            />
            {suggestions.length > 0 && (
              <ul className="lc-fulfil-suggestions">
                {suggestions.map((hit) => (
                  <li key={hit.placeId}>
                    <button
                      type="button"
                      className="lc-fulfil-suggestion-btn"
                      onClick={() => selectSuggestion(hit)}
                    >
                      {hit.formattedAddress}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {suggestionsLoading && <p className="lc-fulfil-map-status">{t('searching_label', 'Searching…')}</p>}

          {mapCenter ? (
            <div className="lc-fulfil-map-wrap">
              <DeliveryPinPicker point={mapCenter} onChange={handlePinDrag} height={180} />
            </div>
          ) : (
            <p className="lc-fulfil-map-status">{t('map_loading_label', 'Loading map…')}</p>
          )}
          <p className="lc-fulfil-map-hint">{t('drag_pin_hint', 'Drag the pin to your exact delivery spot')}</p>
          {point && structuredAddress && !structuredAddress.houseNumber && (
            <p className="lc-fulfil-map-status">
              {t('missing_house_number_hint', "We couldn't detect a house number — please make sure the address includes one.")}
            </p>
          )}

          <button type="button" className="lc-fulfil-use-location-btn" onClick={handleUseMyLocation} disabled={locatingUser}>
            <Navigation size={14} strokeWidth={2.2} />
            {locatingUser ? t('locating_label', 'Locating…') : t('use_my_location_label', 'Use my current location')}
          </button>

          {point && (
            optionsFetching ? (
              <div className="lc-fulfil-area-pill lc-fulfil-area-pill--checking">
                <Loader2 size={15} strokeWidth={2} className="lc-fulfil-spinner" />
                {t('checking_area_label', 'Checking delivery eligibility…')}
              </div>
            ) : delivery && typeof delivery.eligible === 'boolean' && (
              delivery.eligible ? (
                <div className="lc-fulfil-area-pill lc-fulfil-area-pill--eligible">
                  <CheckCircle2 size={15} strokeWidth={2} />
                  {delivery.area?.name
                    ? t('inside_zone_label', 'Inside the {zone} delivery zone').replace('{zone}', delivery.area.name)
                    : t('inside_area_label', 'Inside the delivery area')} ·{' '}
                  {qualifiesForFreeDelivery ? t('free_delivery_label', 'Free delivery') : formatPrice(delivery.fee)}
                </div>
              ) : (
                <div className="lc-fulfil-area-pill lc-fulfil-area-pill--ineligible">
                  <AlertCircle size={15} strokeWidth={2} />
                  {t('outside_area_label', "Sorry, we don't deliver to this address yet")}
                </div>
              )
            )
          )}

          {offerSaveAsActive && (
            <label className="lc-fulfil-save-active-toggle">
              <input
                type="checkbox"
                checked={saveAsActive}
                onChange={(e) => setSaveAsActive(e.target.checked)}
              />
              {t(
                'save_as_active_label',
                'Use this address for future orders too',
              )}
            </label>
          )}
        </div>
      )}

      {method === 'dine_in' && (
        <div className="lc-fulfil-card">
          <p className="lc-fulfil-card-label">{t('party_size_label', 'Party size')}</p>
          <div className="lc-fulfil-party-size-row">
            <button
              type="button"
              className="lc-fulfil-party-size-btn"
              onClick={() => setPartySize((p) => Math.max(1, p - 1))}
              disabled={partySize <= 1}
              aria-label={t('party_size_decrease_label', 'Decrease party size')}
            >
              <Minus size={16} strokeWidth={2.4} />
            </button>
            <span className="lc-fulfil-party-size-value">{partySize}</span>
            <button
              type="button"
              className="lc-fulfil-party-size-btn"
              onClick={() => setPartySize((p) => Math.min(maxPartySize, p + 1))}
              disabled={partySize >= maxPartySize}
              aria-label={t('party_size_increase_label', 'Increase party size')}
            >
              <Plus size={16} strokeWidth={2.4} />
            </button>
          </div>
          <p className="lc-fulfil-map-hint">
            {partySize === 1
              ? t('party_size_guest_singular', '1 guest')
              : t('party_size_guest_plural', '{n} guests').replace('{n}', String(partySize))}
          </p>
          {options?.dine_in?.max_guests_per_slot != null && (
            <p className="lc-fulfil-map-status" style={{ textAlign: 'center' }}>
              {t('party_size_max_hint', 'Max {max} guests per time slot').replace(
                '{max}',
                String(options.dine_in.max_guests_per_slot),
              )}
            </p>
          )}
        </div>
      )}

      <div className="lc-fulfil-time-header">
        <h2 className="lc-fulfil-time-title">{t('time_title', 'Choose a time')}</h2>
        <button
          type="button"
          className="lc-fulfil-date-toggle"
          onClick={() => setDateChoice((d) => (d === 'today' ? 'tomorrow' : 'today'))}
        >
          {dateChoice === 'today' ? t('today_label', 'Today') : t('tomorrow_label', 'Tomorrow')} ›
        </button>
      </div>

      {slotFullNotice && (
        <p className="lc-fulfil-slot-full-notice">
          {t('slot_full_label', 'That time just filled up — please choose another.')}
        </p>
      )}

      {isFullyBooked ? (
        <div className="lc-cart-empty">
          <p>
            {dateChoice === 'today'
              ? t('fully_booked_today', 'Fully booked for the rest of today — try tomorrow.')
              : t('fully_booked_tomorrow', 'Fully booked for tomorrow.')}
          </p>
        </div>
      ) : futureSlots.length > 0 ? (
        <>
          <div className="lc-fulfil-slots-grid">
            {quickSlots.map((slot) => (
              <button
                type="button"
                key={slot.time}
                className={`lc-fulfil-slot-btn${selectedSlot === slot.time ? ' lc-fulfil-slot-btn--selected' : ''}`}
                onClick={() => pickSlot(slot.time)}
              >
                {slot.time}
              </button>
            ))}
            {hasMoreSlots && (
              <button
                type="button"
                className={`lc-fulfil-slot-btn lc-fulfil-slot-btn--custom${isCustomSelection ? ' lc-fulfil-slot-btn--selected' : ''}`}
                onClick={() => setShowSlotPicker(true)}
              >
                {isCustomSelection ? selectedSlot : (
                  <>
                    <Clock3 size={14} strokeWidth={2.2} />
                    {t('custom_label', 'Custom')}
                  </>
                )}
              </button>
            )}
          </div>

          {earliestAvailable && (
            <button
              type="button"
              className="lc-fulfil-earliest-card"
              onClick={() => pickSlot(earliestAvailable)}
            >
              <span>
                <span className="lc-fulfil-earliest-title">{t('earliest_label', 'Earliest available')}</span>
                <span className="lc-fulfil-earliest-sub">
                  {t('earliest_desc', 'Capacity is checked before payment')}
                  {waitMinutes != null && ` · ${t('ready_in_label', 'ready in ~{min} min').replace('{min}', waitMinutes)}`}
                </span>
              </span>
              <span className="lc-fulfil-earliest-badge">{earliestAvailable}</span>
            </button>
          )}
        </>
      ) : (
        <div className="lc-cart-empty">
          <p>{t('no_slots', 'No time slots available for this day.')}</p>
        </div>
      )}

              {method === 'delivery' && selectedSlot && delivery?.area?.estimated_delivery_minutes != null && (
                <div className="lc-fulfil-arrival-card">
                  <Clock3 size={18} strokeWidth={2.2} />
                  <span>
                    <span className="lc-fulfil-arrival-label">{t('arrival_estimate_title', 'Estimated arrival')}</span>
                    <span className="lc-fulfil-arrival-time">
                      {delivery.area.estimated_delivery_max_minutes != null
                        ? `${addMinutesToTime(selectedSlot, delivery.area.estimated_delivery_minutes)}–${addMinutesToTime(selectedSlot, delivery.area.estimated_delivery_max_minutes)}`
                        : addMinutesToTime(selectedSlot, delivery.area.estimated_delivery_minutes)}
                    </span>
                    {isBusy && (
                      <span className="lc-fulfil-arrival-busy-note">
                        {t('arrival_estimate_busy_note', "It's busy right now, so it may take a bit longer")}
                      </span>
                    )}
                  </span>
                </div>
              )}
            </>
          )}

          {showSlotPicker && (
            <SlotPickerSheet
              slots={futureSlots}
              selected={selectedSlot}
              onSelect={(time) => { pickSlot(time); setShowSlotPicker(false); }}
              onClose={() => setShowSlotPicker(false)}
              t={t}
            />
          )}

          {options && method === 'delivery' && delivery && (
            <div className="lc-fulfil-info-row">
              {delivery.fee != null && (
                <div className="lc-fulfil-info-tile">
                  <p className="lc-fulfil-info-title">{t('delivery_fee_label', 'Delivery fee')}</p>
                  <p className={`lc-fulfil-info-value${qualifiesForFreeDelivery ? ' lc-fulfil-info-value--success' : ''}`}>
                    {qualifiesForFreeDelivery
                      ? t('free_delivery_reached_label', 'Free')
                      : freeDeliveryThreshold != null
                        ? t('free_delivery_more_label', '{fee} · spend {amount} more for free delivery')
                            .replace('{fee}', formatPrice(delivery.fee))
                            .replace('{amount}', formatPrice(freeDeliveryThreshold - subtotal))
                        : formatPrice(delivery.fee)}
                  </p>
                </div>
              )}
              <div className="lc-fulfil-info-tile">
                <p className="lc-fulfil-info-title">{t('minimum_order_label', 'Minimum order')}</p>
                <p className={`lc-fulfil-info-value${minimumReached ? '' : ' lc-fulfil-info-value--warn'}`}>
                  {formatPrice(delivery.minimum_order)} · {minimumReached
                    ? t('minimum_reached_label', 'reached')
                    : t('minimum_more_label', 'spend {amount} more').replace('{amount}', formatPrice(delivery.minimum_order - subtotal))}
                </p>
              </div>
            </div>
          )}
        </>
      )}

      <div className="lc-cart-footer">
        <button
          type="button"
          className="lc-cart-checkout-btn"
          onClick={handleContinue}
          disabled={!canContinue || setFulfilment.isPending}
        >
          {setFulfilment.isPending ? t('saving_label', 'Saving…') : t('continue_label', 'Continue')}
        </button>
        {setFulfilment.error && setFulfilment.error?.data?.error !== 'slot_full' && (
          <p className="lc-fulfil-error">{setFulfilment.error.message}</p>
        )}
      </div>
    </main>
  );
};

export default FulfilmentPage;
