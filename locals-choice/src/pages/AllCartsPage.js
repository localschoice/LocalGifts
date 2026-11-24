import React, { useLayoutEffect } from 'react';
import { ChevronLeft, ShoppingBag } from 'lucide-react';
import '../styles/LocationDetails.css';
import '../styles/CartPage.css';
import '../styles/AllCartsPage.css';
import { useCmsPage } from '../hooks/useCms';
import { useLocale } from '../context/LocaleContext';
import { useMe } from '../hooks/useAuth';
import { useAuthModal } from '../context/AuthContext';
import { useAllCarts } from '../hooks/useCart';
import BenefitImage from '../components/BenefitImage';
import Skeleton from '../components/Skeleton';
import { formatPrice } from '../utils/formatPrice';

const AllCartsSkeleton = () => (
  <div className="lc-all-carts-list">
    {[0, 1].map((i) => (
      <div className="lc-all-carts-card" key={i}>
        <Skeleton w={56} h={56} r={12} />
        <div className="lc-all-carts-card-body">
          <Skeleton w="50%" h={15} r={4} />
          <Skeleton w="30%" h={12} r={4} style={{ marginTop: 6 }} />
        </div>
        <Skeleton w={110} h={36} r={999} />
      </div>
    ))}
  </div>
);

const AllCartsPage = ({ onNavigate }) => {
  const { locale } = useLocale();
  const t = useCmsPage('cart');
  const { data: me } = useMe();
  const isLoggedIn = !!me;
  const { open: openAuthModal } = useAuthModal();
  const { data, isLoading } = useAllCarts(locale, isLoggedIn);

  useLayoutEffect(() => {
    document.body.classList.add('ld-mob-fullscreen');
    return () => document.body.classList.remove('ld-mob-fullscreen');
  }, []);

  const carts = data?.carts ?? [];

  return (
    <main className="lc-cart-page">
      <div className="lc-cart-header">
        <div className="lc-cart-header-left">
          <button type="button" className="lc-cart-back" onClick={() => onNavigate('locations')} aria-label="Back">
            <ChevronLeft size={22} strokeWidth={2.2} />
          </button>
          <h1 className="lc-cart-title">{t('all_carts_title', 'Your carts')}</h1>
        </div>
      </div>

      {!isLoggedIn ? (
        <div className="lc-cart-empty">
          <p>{t('login_required', 'Log in to view your cart.')}</p>
          <button type="button" className="lc-cart-empty-cta" onClick={() => openAuthModal('login')}>
            {t('login_cta', 'Log in')}
          </button>
        </div>
      ) : isLoading ? (
        <AllCartsSkeleton />
      ) : carts.length === 0 ? (
        <div className="lc-cart-empty">
          <ShoppingBag size={40} strokeWidth={1.5} color="var(--lc-dark-text-secondary)" />
          <p>{t('all_carts_empty', "You don't have any open carts yet.")}</p>
          <button type="button" className="lc-cart-empty-cta" onClick={() => onNavigate('locations')}>
            {t('browse_menu_label', 'Browse the menu')}
          </button>
        </div>
      ) : (
        <div className="lc-all-carts-list">
          {carts.map((cart) => (
            <button
              type="button"
              className="lc-all-carts-card"
              key={cart.location_id}
              onClick={() => onNavigate('location-cart', null, { slug: cart.location_slug })}
            >
              <div className="lc-all-carts-card-img-wrap">
                <BenefitImage src={cart.location_image} alt={cart.location_name} className="lc-all-carts-card-img" iconSize={20} />
              </div>
              <div className="lc-all-carts-card-body">
                <h3 className="lc-all-carts-card-name">{cart.location_name}</h3>
                <p className="lc-all-carts-card-meta">
                  {cart.item_count} {t('items_label', 'items')} · {formatPrice(cart.total_before_fulfilment)}
                </p>
              </div>
              <span className="lc-all-carts-card-cta">{t('view_cart_label', 'View your cart')}</span>
            </button>
          ))}
        </div>
      )}
    </main>
  );
};

export default AllCartsPage;
