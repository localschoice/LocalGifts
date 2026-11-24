import React, { useEffect, useLayoutEffect, useState } from 'react';
import { ChevronLeft, MoreHorizontal } from 'lucide-react';
import '../styles/LocationDetails.css';
import '../styles/CartPage.css';
import '../styles/FulfilmentPage.css';
import { useCmsPage } from '../hooks/useCms';
import { useLocale } from '../context/LocaleContext';
import { useMe } from '../hooks/useAuth';
import { useAuthModal } from '../context/AuthContext';
import { useCart, useSetCartContact } from '../hooks/useCart';
import CheckoutProgress from '../components/CheckoutProgress';
import Skeleton from '../components/Skeleton';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Stands in for the name/phone/email fields while the cart is still loading
// (its saved contact, if any, is what the fields prefill from) — avoids a
// flash of empty inputs that then jump to filled once the prefill effect runs.
const ContactDetailsSkeleton = () => (
  <div className="lc-fulfil-card">
    <Skeleton w="30%" h={13} r={4} style={{ marginBottom: 8 }} />
    <Skeleton w="100%" h={48} r={12} style={{ marginBottom: 16 }} />
    <Skeleton w="30%" h={13} r={4} style={{ marginBottom: 8 }} />
    <Skeleton w="100%" h={48} r={12} style={{ marginBottom: 16 }} />
    <Skeleton w="30%" h={13} r={4} style={{ marginBottom: 8 }} />
    <Skeleton w="100%" h={48} r={12} />
  </div>
);

const ContactDetailsPage = ({ slug, onNavigate }) => {
  const { locale } = useLocale();
  const t = useCmsPage('contact_details');
  const { data: me } = useMe();
  const isLoggedIn = !!me;
  const { open: openAuthModal } = useAuthModal();
  const returnTo = new URLSearchParams(window.location.search).get('returnTo');
  const backToCart = () => onNavigate('location-cart', null, { slug });
  const backToFulfilment = () => onNavigate('location-fulfilment', null, { slug });
  // Contact details are always followed by Checkout in the flow, whether
  // this page was reached in order or via an "Edit" link from Checkout.
  const goToCheckout = () => onNavigate('location-checkout', null, { slug });

  const { data: cart, isLoading: cartLoading } = useCart(isLoggedIn ? slug : null, locale);
  const setContact = useSetCartContact(slug, locale);

  useLayoutEffect(() => {
    document.body.classList.add('ld-mob-fullscreen');
    return () => document.body.classList.remove('ld-mob-fullscreen');
  }, []);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [prefilled, setPrefilled] = useState(false);

  // Prefill once from whatever the cart already has saved (editing an earlier
  // submission), else from the logged-in profile (name/email only — there's
  // no phone on the customer profile, so that field always starts blank).
  useEffect(() => {
    if (prefilled) return;
    if (cart?.contact?.name || cart?.contact?.email || cart?.contact?.phone) {
      setName(cart.contact.name || '');
      setPhone(cart.contact.phone || '');
      setEmail(cart.contact.email || '');
      setPrefilled(true);
    } else if (me) {
      setName(me.name || '');
      setEmail(me.email || '');
      setPrefilled(true);
    }
  }, [cart, me, prefilled]);

  const hasFulfilment = !!cart?.fulfilment?.method;
  const hasContact = !!cart?.contact?.name;
  const canContinue = name.trim().length > 0 && phone.trim().length > 0 && EMAIL_RE.test(email.trim());

  const handleContinue = () => {
    if (!canContinue || setContact.isPending) return;
    setContact.mutate(
      { name: name.trim(), phone: phone.trim(), email: email.trim() },
      { onSuccess: goToCheckout }
    );
  };

  if (!isLoggedIn) {
    return (
      <main className="lc-cart-page">
        <div className="lc-cart-header">
          <div className="lc-cart-header-left">
            <button type="button" className="lc-cart-back" onClick={backToCart} aria-label="Back">
              <ChevronLeft size={22} strokeWidth={2.2} />
            </button>
            <h1 className="lc-cart-title">{t('title', 'Contact Details')}</h1>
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

  return (
    <main className="lc-cart-page">
      <div className="lc-cart-header">
        <div className="lc-cart-header-left">
          <button type="button" className="lc-cart-back" onClick={backToFulfilment} aria-label="Back">
            <ChevronLeft size={22} strokeWidth={2.2} />
          </button>
          <h1 className="lc-cart-title">{t('title', 'Contact Details')}</h1>
        </div>
        <button type="button" className="lc-cart-edit" aria-label="More options">
          <MoreHorizontal size={20} strokeWidth={2} />
        </button>
      </div>

      <CheckoutProgress
        currentIndex={2}
        slug={slug}
        onNavigate={onNavigate}
        navData={returnTo === 'checkout' ? { returnTo } : undefined}
        hasFulfilment={hasFulfilment}
        hasContact={hasContact}
      />

      {cartLoading ? (
        <ContactDetailsSkeleton />
      ) : (
        <div className="lc-fulfil-card">
          <p className="lc-fulfil-card-label">{t('name_label', 'Full name')}</p>
          <input
            type="text"
            className="lc-fulfil-input"
            placeholder={t('name_placeholder', 'John Doe')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
          />

          <p className="lc-fulfil-card-label">{t('phone_label', 'Phone number')}</p>
          <input
            type="tel"
            className="lc-fulfil-input"
            placeholder={t('phone_placeholder', '+31 6 12345678')}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="tel"
          />

          <p className="lc-fulfil-card-label">{t('email_label', 'Email address')}</p>
          <input
            type="email"
            className="lc-fulfil-input"
            placeholder={t('email_placeholder', 'john.doe@email.com')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </div>
      )}

      <div className="lc-cart-footer">
        <button
          type="button"
          className="lc-cart-checkout-btn"
          onClick={handleContinue}
          disabled={!canContinue || setContact.isPending}
        >
          {setContact.isPending ? t('saving_label', 'Saving…') : t('continue_label', 'Continue')}
        </button>
        {setContact.error && <p className="lc-fulfil-error">{setContact.error.message}</p>}
      </div>
    </main>
  );
};

export default ContactDetailsPage;
