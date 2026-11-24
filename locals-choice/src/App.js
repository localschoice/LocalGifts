import { useState, useEffect } from 'react';
import { safeSet } from './lib/safeStorage';
import './styles/global.css';
import Header from './components/Header';
import Footer from './components/Footer';
import Home from './pages/Home';
import Dashboard from './pages/Dashboard';
import Locations from './pages/Locations';
import Passes from './pages/Passes';
import Membership from './pages/Membership';
import BusinessBenefit from './pages/BusinessBenefit';
import MemberBenefits from './pages/MemberBenefits';
import FAQ from './pages/FAQ';
import HowItWorks from './pages/HowItWorks';
import MyPass from './pages/MyPass';
import PassDetails from './pages/PassDetails';
import LocationDetails from './pages/LocationDetails';
import CartPage from './pages/CartPage';
import AllCartsPage from './pages/AllCartsPage';
import FulfilmentPage from './pages/FulfilmentPage';
import ContactDetailsPage from './pages/ContactDetailsPage';
import CheckoutPage from './pages/CheckoutPage';
import TrackOrderPage from './pages/TrackOrderPage';
import BenefitDetails from './pages/BenefitDetails';
import ThankYou from './pages/ThankYou';
import PaymentFailed from './pages/PaymentFailed';
import ValidatePass from './pages/ValidatePass';
import AuthModal from './components/AuthModal';
import ContactModal from './components/ContactModal';
import ActivityToast from './components/ActivityToast';
import { useAuthModal } from './context/AuthContext';
import PartnerDashboard from './pages/PartnerDashboard';
import MyReferral from './pages/MyReferral';
import Activity from './pages/Activity';
import Settings from './pages/Settings';
import Preferences from './pages/Preferences';
import Payments from './pages/Payments';
import Likes from './pages/Likes';
import Profile from './pages/Profile';
import Inquiry from './pages/Inquiry';
import ResetPassword from './pages/ResetPassword';
import EmailVerified from './pages/EmailVerified';
import AuthCallback from './pages/AuthCallback';
import BottomNav from './components/BottomNav';
import ChoiceBenefits from './pages/ChoiceBenefits';
import About from './pages/About';
import ForPartners from './pages/ForPartners';
import Community from './pages/Community';
import ScanPage from './pages/ScanPage';
import ScanResultPage from './pages/ScanResultPage';
import ClaimPage from './pages/ClaimPage';
import VendorClaimsPage from './pages/VendorClaimsPage';
import VendorClaimDetailPage from './pages/VendorClaimDetailPage';
import QRScanPage from './pages/QRScanPage';
import PrivacyPolicy from './pages/PrivacyPolicy';
import TermsConditions from './pages/TermsConditions';
import ComingSoon from './pages/ComingSoon';
import TenPrinciples from './pages/TenPrinciples';
import AreaHaarlemCoast from './pages/AreaHaarlemCoast';
import Gifts from './pages/Gifts';
import GiftDetails from './pages/GiftDetails';
import GiftLocation from './pages/GiftLocation';
import GiftCheckout from './pages/GiftCheckout';
import GiftThankYou from './pages/GiftThankYou';
import GiftReveal from './pages/GiftReveal';
import GiftReview from './pages/GiftReview';
import GiftRedeem from './pages/GiftRedeem';
import Onboarding from './pages/Onboarding';
import { useOnboardingGate, useCompleteOnboarding } from './hooks/useOnboarding';
import { useMe } from './hooks/useAuth';

// Auth-transition pages must be allowed to finish before the onboarding gate kicks in.
const ONBOARDING_EXEMPT_PAGES = ['auth-callback', 'reset-password', 'email-verified'];

const pathToPage = {
  '/': 'home',
  '/dashboard': 'dashboard',
  '/locations': 'locations',
  '/passes': 'passes',
  '/membership': 'membership',
  '/inquiry': 'inquiry',
  '/business-benefits': 'business-benefits',
  '/choice-benefits': 'choice-benefits',
  '/about': 'about',
  '/why-locals-choice': 'about',
  '/for-business': 'for-business',
  '/for-partners': 'for-business',
  '/community': 'community',
  '/faq': 'faq',
  '/how-it-works': 'how-it-works',
  '/my-pass': 'my-pass',
  '/pass-details': 'pass-details',
  '/member-benefits': 'member-benefits',
  '/thank-you': 'thank-you',
  '/payment-failed': 'payment-failed',
  '/reset-password': 'reset-password',
  '/my-referrals': 'my-referrals',
  '/activity': 'activity',
  '/settings': 'settings',
  '/settings/preferences': 'preferences',
  '/payments': 'payments',
  '/likes': 'likes',
  '/profile': 'profile',
  '/auth/verified': 'email-verified',
  '/auth/callback': 'auth-callback',
  '/pass': 'my-pass',
  '/qr-scanner': 'qr-scanner',
  '/privacy': 'privacy',
  '/terms': 'terms',
  '/coming-soon': 'coming-soon',
  '/ten-principles': 'ten-principles',
  '/haarlem-coast': 'area-haarlem-coast',
};

const pageToPath = {
  home: '/',
  dashboard: '/dashboard',
  locations: '/locations',
  passes: '/passes',
  membership: '/membership',
  inquiry: '/inquiry',
  'business-benefits': '/business-benefits',
  'choice-benefits': '/choice-benefits',
  about: '/about',
  'for-business': '/for-business',
  community: '/community',
  faq: '/faq',
  'how-it-works': '/how-it-works',
  'my-pass': '/my-pass',
  'pass-details': '/pass-details',
  'member-benefits': '/member-benefits',
  'thank-you': '/thank-you',
  'payment-failed': '/payment-failed',
  'reset-password': '/reset-password',
  'my-referrals': '/my-referrals',
  activity: '/activity',
  settings: '/settings',
  preferences: '/settings/preferences',
  payments: '/payments',
  likes: '/likes',
  profile: '/profile',
  'email-verified': '/auth/verified',
  'qr-scanner': '/qr-scanner',
  privacy: '/privacy',
  terms: '/terms',
  'coming-soon': '/coming-soon',
  'ten-principles': '/ten-principles',
  'area-haarlem-coast': '/haarlem-coast',
};

function getPageFromPath() {
  const path = window.location.pathname;
  // Localgifts (§38 API_DOCS) — a standalone, unauthenticated gift-card site,
  // own dark brand, no Header/Footer/BottomNav (see the standalone block below).
  // More specific patterns are checked before the generic '/gifts/:id' below,
  // same technique already used for '/locations/:slug/benefits/:dealId' above.
  if (path === '/gifts') return 'gifts';
  if (/^\/gifts\/location\/[^/]+$/.test(path)) return 'gift-location';
  if (/^\/gifts\/checkout\/[^/]+$/.test(path)) return 'gift-checkout';
  if (/^\/gifts\/reveal\/[^/]+$/.test(path)) return 'gift-reveal';
  if (/^\/gifts\/review\/[^/]+$/.test(path)) return 'gift-review';
  if (/^\/gifts\/redeem\/[^/]+$/.test(path)) return 'gift-redeem';
  if (/^\/gifts\/[^/]+$/.test(path)) return 'gift-details';
  // Exception: this exact path is hardcoded server-side as the Mollie
  // redirectUrl (BACKEND controllers/lg.checkout.controller.js) — it can't be
  // renamed here without also changing that already-live payment flow.
  if (path === '/lg/thank-you') return 'gift-thank-you';
  if (path.startsWith('/validate/')) return 'validate';
  if (/^\/scan\/[^/]+\/result$/.test(path)) return 'scan-result';
  if (path.startsWith('/scan/')) return 'scan';
  if (path.startsWith('/claim/')) return 'claim';
  if (/^\/vendor\/claims\/[^/]+\/[^/]+$/.test(path)) return 'vendor-claim-detail';
  if (path.startsWith('/vendor/claims/')) return 'vendor-claims';
  if (path.startsWith('/partner/dashboard/')) return 'partner-dashboard';
  if (/^\/locations\/[^/]+\/benefits\/[^/]+$/.test(path)) return 'benefit-details';
  if (/^\/orders\/[^/]+\/track$/.test(path)) return 'order-track';
  if (path === '/cart/fulfilment') return 'location-fulfilment';
  if (path === '/cart/contact') return 'location-contact';
  if (path === '/cart/checkout') return 'location-checkout';
  if (path === '/cart') {
    return new URLSearchParams(window.location.search).get('location') ? 'location-cart' : 'all-carts';
  }
  if (/^\/locations\/.+/.test(path)) return 'location-details';
  return pathToPage[path] || 'home';
}

const CART_SUBPATHS = ['/cart', '/cart/fulfilment', '/cart/contact', '/cart/checkout'];

// Pages whose `data` argument is a routing param (slug, dealId, etc.), not a
// pass to hand off to MyPass/Membership — never stash it as selectedPassData.
const NO_PASS_DATA_PAGES = [
  'location-details', 'benefit-details', 'location-cart', 'all-carts',
  'location-fulfilment', 'location-contact', 'location-checkout', 'qr-scanner',
  'order-track',
];

function getSlugFromPath() {
  const path = window.location.pathname;
  if (CART_SUBPATHS.includes(path)) {
    return new URLSearchParams(window.location.search).get('location');
  }
  const m = path.match(/^\/locations\/([^/]+)(?:\/benefits\/[^/]+)?$/);
  return m ? m[1] : null;
}

function getBenefitParamsFromPath() {
  const m = window.location.pathname.match(/^\/locations\/([^/]+)\/benefits\/([^/]+)$/);
  return m ? { locationSlug: m[1], dealId: m[2] } : null;
}

function getOrderIdFromPath() {
  const m = window.location.pathname.match(/^\/orders\/([^/]+)\/track$/);
  return m ? m[1] : null;
}

function App() {
  const [currentPage, setCurrentPage] = useState(getPageFromPath);
  const [pendingScroll, setPendingScroll] = useState(null);
  const [selectedPassData, setSelectedPassData] = useState(null);
  const [locationSlug, setLocationSlug] = useState(getSlugFromPath);
  const [benefitParams, setBenefitParams] = useState(getBenefitParamsFromPath);
  const [orderId, setOrderId] = useState(getOrderIdFromPath);
  const [scanDealId, setScanDealId] = useState(null);
  const { open: openAuthModal } = useAuthModal();
  const { data: me, isLoading: meLoading } = useMe();
  const isLoggedIn = !!me;
  const { needsOnboarding, resumeStep } = useOnboardingGate();
  const { mutate: completeOnboarding } = useCompleteOnboarding();
  // Local, synchronous guard against a one-tick race: the /me cache flip from
  // completeOnboarding() lands async, but navigateTo('home') right after finishing
  // re-renders immediately — without this, the gate would still see the stale
  // needsOnboarding=true and flash the onboarding flow again on the page we just left it for.
  const [onboardingJustFinished, setOnboardingJustFinished] = useState(false);

  const navigateTo = (requestedPage, scrollId = null, data = null) => {
    // Logged-in users land on their dashboard instead of the marketing Home page.
    const page = requestedPage === 'home' && isLoggedIn ? 'dashboard' : requestedPage;
    let path = pageToPath[page] || '/';
    if (page === 'location-details' && data?.slug) {
      path = `/locations/${data.slug}`;
      setLocationSlug(data.slug);
    }
    if (page === 'benefit-details' && data?.locationSlug && data?.id) {
      path = `/locations/${data.locationSlug}/benefits/${data.id}`;
      setBenefitParams({ locationSlug: data.locationSlug, dealId: data.id });
    }
    if (page === 'location-cart' && data?.slug) {
      path = `/cart?location=${encodeURIComponent(data.slug)}`;
      setLocationSlug(data.slug);
    }
    if (page === 'all-carts') {
      path = '/cart';
    }
    if (page === 'location-fulfilment' && data?.slug) {
      path = `/cart/fulfilment?location=${encodeURIComponent(data.slug)}`;
      if (data?.returnTo) path += `&returnTo=${encodeURIComponent(data.returnTo)}`;
      setLocationSlug(data.slug);
    }
    if (page === 'location-contact' && data?.slug) {
      path = `/cart/contact?location=${encodeURIComponent(data.slug)}`;
      if (data?.returnTo) path += `&returnTo=${encodeURIComponent(data.returnTo)}`;
      setLocationSlug(data.slug);
    }
    if (page === 'location-checkout' && data?.slug) {
      path = `/cart/checkout?location=${encodeURIComponent(data.slug)}`;
      setLocationSlug(data.slug);
    }
    if (page === 'order-track' && data?.id) {
      path = `/orders/${data.id}/track`;
      setOrderId(data.id);
    }
    // Scoping a scan to the specific benefit the user opened it from — see QRScanPage.js.
    if (page === 'qr-scanner') setScanDealId(data?.dealId || null);
    window.history.pushState(null, '', path);
    setCurrentPage(page);
    if (data && !NO_PASS_DATA_PAGES.includes(page)) setSelectedPassData(data);
    if (scrollId) {
      setPendingScroll(scrollId);
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  };

  // Dashboard is a protected page, same as My Pass / Settings / etc: a logged-in user
  // landing on "/" (fresh load, refresh, back button, not just a Home nav click) gets
  // sent there, and logging out while on it (or the auth state simply not having
  // resolved yet at click time) sends them straight back to "/".
  useEffect(() => {
    if (currentPage === 'home' && isLoggedIn) {
      window.history.replaceState(null, '', '/dashboard');
      setCurrentPage('dashboard');
    } else if (currentPage === 'dashboard' && !isLoggedIn && !meLoading) {
      window.history.replaceState(null, '', '/');
      setCurrentPage('home');
    }
  }, [currentPage, isLoggedIn, meLoading]);

  // On initial load: persist referral/partner codes from URL and trigger hash scroll
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const partnerCode  = params.get('partner');
    const referralCode = params.get('ref');
    if (partnerCode)  safeSet('lc_partner_code',   partnerCode);
    if (referralCode) safeSet('lc_referral_code',  referralCode);

    if (params.get('error') === 'oauth_failed') openAuthModal('login');

    const hash = window.location.hash.replace('#', '');
    if (hash) setPendingScroll(hash);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle browser back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      setCurrentPage(getPageFromPath());
      setLocationSlug(getSlugFromPath());
      setBenefitParams(getBenefitParamsFromPath());
      setOrderId(getOrderIdFromPath());
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Mobile Safari (especially a backgrounded/reopened tab) can restore the page
  // from its back-forward cache with a form field still focused — the keyboard
  // then pops open the instant the tab becomes visible, before anyone tapped
  // anything. Blur whatever's focused on that restore, and once more right
  // after our own first paint as a belt-and-suspenders for the same case on a
  // fresh load.
  useEffect(() => {
    const blurStrayFocus = () => {
      const el = document.activeElement;
      if (el && el !== document.body && typeof el.blur === 'function') el.blur();
    };
    blurStrayFocus();
    window.addEventListener('pageshow', blurStrayFocus);
    return () => window.removeEventListener('pageshow', blurStrayFocus);
  }, []);

  // The fixed bottom nav is pinned to the layout viewport, but iOS Safari scrolls
  // that viewport to bring a focused field above the keyboard — dragging the nav
  // bar up into the middle of the screen along with it. Simplest fix: hide it
  // for as long as the keyboard is actually open, same as most mobile apps do.
  //
  // `focusin` adds the class right away so there's no flash of the nav before the
  // keyboard finishes animating up. But `focusout` alone can't be trusted to
  // remove it: dismissing the keyboard via a device's native back button/gesture
  // closes the keyboard without blurring the field — the input stays focused, so
  // no focusout ever fires and the nav would stay hidden forever. The
  // visualViewport height is what the keyboard actually affects, so it's used as
  // the authoritative signal for "the keyboard closed" regardless of focus state.
  useEffect(() => {
    const isTextInput = (el) =>
      el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit'].includes(el.type)));
    const handleFocusIn = (e) => {
      if (isTextInput(e.target)) document.body.classList.add('lc-keyboard-open');
    };
    document.addEventListener('focusin', handleFocusIn);

    // iOS Safari can leave the page zoomed in after a focused field made it
    // zoom (e.g. a still-undersized input elsewhere, or the visitor's own
    // pinch-zoom) — normally the zoom should snap back once you tap away, but
    // Safari doesn't always do that on its own. Forcing maximum-scale=1 for a
    // moment snaps it back to 1:1; reverting it right after keeps pinch-zoom
    // available the rest of the time (this isn't meant to disable zoom).
    const resetIOSZoom = () => {
      const viewport = document.querySelector('meta[name="viewport"]');
      if (!viewport) return;
      const original = viewport.getAttribute('content');
      viewport.setAttribute('content', `${original}, maximum-scale=1.0`);
      setTimeout(() => viewport.setAttribute('content', original), 350);
    };

    const vv = window.visualViewport;
    let handleViewportResize = null;
    if (vv) {
      let wasOpen = false;
      // A shrink of more than ~120px from the layout viewport is the keyboard —
      // anything smaller is just the address bar collapsing/expanding on scroll.
      handleViewportResize = () => {
        const shrunk = window.innerHeight - vv.height > 120;
        document.body.classList.toggle('lc-keyboard-open', shrunk);
        // Same "closed regardless of focus state" signal used above — covers
        // the native back-button/gesture dismissal, not just a plain blur.
        if (wasOpen && !shrunk) resetIOSZoom();
        wasOpen = shrunk;
      };
      vv.addEventListener('resize', handleViewportResize);
    } else {
      // No visualViewport support — fall back to plain focus/blur tracking.
      const handleFocusOut = (e) => {
        if (isTextInput(e.target)) {
          document.body.classList.remove('lc-keyboard-open');
          resetIOSZoom();
        }
      };
      document.addEventListener('focusout', handleFocusOut);
      handleViewportResize = null;
      return () => {
        document.removeEventListener('focusin', handleFocusIn);
        document.removeEventListener('focusout', handleFocusOut);
      };
    }

    return () => {
      document.removeEventListener('focusin', handleFocusIn);
      if (handleViewportResize) vv.removeEventListener('resize', handleViewportResize);
    };
  }, []);

  // Handle navigate-then-scroll
  useEffect(() => {
    if (pendingScroll) {
      const timer = setTimeout(() => {
        document.getElementById(pendingScroll)?.scrollIntoView({ behavior: 'smooth' });
        setPendingScroll(null);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [currentPage, pendingScroll]);

  // Standalone pages — no chrome
  if (currentPage === 'scan') return <ScanPage />;
  if (currentPage === 'scan-result') return <ScanResultPage />;
  if (currentPage === 'claim') return <ClaimPage />;
  if (currentPage === 'vendor-claims') return <VendorClaimsPage />;
  if (currentPage === 'vendor-claim-detail') return <VendorClaimDetailPage />;

  // Localgifts — its own dark "premium gifting" brand, no login anywhere in
  // this feature (API_DOCS.md §38), so it bypasses Header/Footer/BottomNav
  // and the onboarding gate below entirely, same as scan/claim above.
  if (currentPage === 'gifts') return <Gifts />;
  if (currentPage === 'gift-details') return <GiftDetails />;
  if (currentPage === 'gift-location') return <GiftLocation />;
  if (currentPage === 'gift-checkout') return <GiftCheckout />;
  if (currentPage === 'gift-thank-you') return <GiftThankYou />;
  if (currentPage === 'gift-reveal') return <GiftReveal />;
  if (currentPage === 'gift-review') return <GiftReview />;
  if (currentPage === 'gift-redeem') return <GiftRedeem />;

  // First-login gate — no Header/Footer/BottomNav while the user completes onboarding.
  if (needsOnboarding && !onboardingJustFinished && !ONBOARDING_EXEMPT_PAGES.includes(currentPage)) {
    return (
      <Onboarding
        resumeStep={resumeStep}
        onComplete={({ skipped = false, destination } = {}) => {
          setOnboardingJustFinished(true);
          completeOnboarding(skipped);
          navigateTo(destination || 'home');
        }}
      />
    );
  }

  return (
    <>
  <Header currentPage={currentPage} onNavigate={navigateTo} />
  {currentPage === 'home' && <Home onNavigate={navigateTo} />}
  {currentPage === 'dashboard' && <Dashboard onNavigate={navigateTo} />}
  {currentPage === 'locations' && <Locations onNavigate={navigateTo} />}
  {currentPage === 'passes' && <Passes onNavigate={navigateTo} />}
  {currentPage === 'membership' && <Membership onNavigate={navigateTo} selectedPass={selectedPassData} />}
  {currentPage === 'business-benefits' && <BusinessBenefit onNavigate={navigateTo} />}
  {currentPage === 'choice-benefits' && <ChoiceBenefits onNavigate={navigateTo} />}
  {currentPage === 'about' && <About onNavigate={navigateTo} />}
  {currentPage === 'for-business' && <ForPartners onNavigate={navigateTo} />}
  {currentPage === 'coming-soon' && <ComingSoon onNavigate={navigateTo} />}
  {currentPage === 'ten-principles' && <TenPrinciples onNavigate={navigateTo} />}
  {currentPage === 'area-haarlem-coast' && <AreaHaarlemCoast onNavigate={navigateTo} />}
  {currentPage === 'community' && <Community onNavigate={navigateTo} />}
  {currentPage === 'faq' && <FAQ onNavigate={navigateTo} />}
  {currentPage === 'how-it-works' && <HowItWorks onNavigate={navigateTo} />}
  {currentPage === 'my-pass' && <MyPass onNavigate={navigateTo} selectedPass={selectedPassData} />}
  {currentPage === 'pass-details' && <PassDetails onNavigate={navigateTo} />}
  {currentPage === 'location-details' && <LocationDetails slug={locationSlug} onNavigate={navigateTo} />}
  {currentPage === 'location-cart' && <CartPage slug={locationSlug} onNavigate={navigateTo} />}
  {currentPage === 'all-carts' && <AllCartsPage onNavigate={navigateTo} />}
  {currentPage === 'location-fulfilment' && <FulfilmentPage slug={locationSlug} onNavigate={navigateTo} />}
  {currentPage === 'location-contact' && <ContactDetailsPage slug={locationSlug} onNavigate={navigateTo} />}
  {currentPage === 'location-checkout' && <CheckoutPage slug={locationSlug} onNavigate={navigateTo} />}
  {currentPage === 'order-track' && <TrackOrderPage orderId={orderId} onNavigate={navigateTo} />}
  {currentPage === 'benefit-details' && <BenefitDetails locationSlug={benefitParams?.locationSlug} dealId={benefitParams?.dealId} onNavigate={navigateTo} />}
  {currentPage === 'member-benefits' && <MemberBenefits onNavigate={navigateTo} />}
  {currentPage === 'thank-you'      && <ThankYou      onNavigate={navigateTo} />}
  {currentPage === 'payment-failed' && <PaymentFailed onNavigate={navigateTo} />}
  {currentPage === 'reset-password'  && <ResetPassword  onNavigate={navigateTo} />}
  {currentPage === 'email-verified'  && <EmailVerified  onNavigate={navigateTo} />}
  {currentPage === 'auth-callback'   && <AuthCallback />}
  {currentPage === 'validate' && <ValidatePass />}
  {currentPage === 'partner-dashboard' && <PartnerDashboard />}
  {currentPage === 'my-referrals' && <MyReferral onNavigate={navigateTo} />}
  {currentPage === 'activity' && <Activity onNavigate={navigateTo} />}
  {currentPage === 'settings' && <Settings onNavigate={navigateTo} />}
  {currentPage === 'preferences' && <Preferences onNavigate={navigateTo} />}
  {currentPage === 'payments' && <Payments onNavigate={navigateTo} />}
  {currentPage === 'likes' && <Likes onNavigate={navigateTo} />}
  {currentPage === 'profile' && <Profile onNavigate={navigateTo} />}
  {currentPage === 'inquiry' && <Inquiry onNavigate={navigateTo} />}
  {currentPage === 'qr-scanner' && <QRScanPage dealId={scanDealId} />}
  {currentPage === 'privacy' && <PrivacyPolicy onNavigate={navigateTo} />}
  {currentPage === 'terms' && <TermsConditions onNavigate={navigateTo} />}
  <AuthModal />
  <ContactModal />
  <ActivityToast onNavigate={navigateTo} />
  {/* Coming Soon is a standalone marketing page with its own inline footer. */}
  {currentPage !== 'coming-soon' && <Footer onNavigate={navigateTo} currentPage={currentPage} />}
  <BottomNav currentPage={currentPage} onNavigate={navigateTo} />
</>
  );
}

export default App;
