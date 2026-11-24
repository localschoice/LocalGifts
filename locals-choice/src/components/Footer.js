import React from 'react';
import '../styles/Footer.css';
import { useCmsPage } from '../hooks/useCms';
import { useLocale } from '../context/LocaleContext';
import { useContactModal } from '../context/ContactModalContext';

const LINKS = {
  en: {
    locations: 'Locations',
    howItWorks: 'How It Works',
    membershipPasses: 'Membership Passes',
    faq: 'FAQ',
    community: 'Community',
    forBusiness: 'For Business',
    contact: 'Contact',
    privacy: 'Privacy Policy',
    terms: 'Terms & Conditions',
    cookies: 'Cookie Policy',
  },
  nl: {
    locations: 'Locaties',
    howItWorks: 'Hoe Het Werkt',
    membershipPasses: 'Lidmaatschapspassen',
    faq: 'FAQ',
    community: 'Gemeenschap',
    forBusiness: 'Voor Bedrijven',
    contact: 'Contact',
    privacy: 'Privacybeleid',
    terms: 'Algemene Voorwaarden',
    cookies: 'Cookiebeleid',
  },
};

const Footer = ({ onNavigate, currentPage }) => {
  const t      = useCmsPage('global');
  const { locale } = useLocale();
  const lnk    = LINKS[locale] ?? LINKS.en;
  const { open: openContactModal } = useContactModal();

  return (
    <footer>
      <div className={`lc-footer${['locations', 'passes', 'membership', 'partner-dashboard'].includes(currentPage) ? ' lc-footer--hide-mob' : ''}`}>
        <div className="lc-footer-inner">

          <div className="lc-footer-brand">
            <div className="lc-footer-logo-wrap" onClick={() => onNavigate('home')} style={{ cursor: 'pointer' }}>
              <div className="lc-footer-logo-icon">
                <img src="/logo-without-text-white-stripe.png" alt="Locals Choice" />
              </div>
              <span className="lc-footer-brand-name">Locals Choice</span>
            </div>
            <p className="lc-footer-brand-desc">
              {t('footer.tagline', 'Discover curated local favorites and unlock exclusive rewards.')}
            </p>
          </div>

          <div className="lc-footer-col">
            <h4 className="lc-footer-col-title">{t('footer.explore_title', 'Explore')}</h4>
            <div className="lc-footer-col-links">
              <a href="/locations"     onClick={e => { e.preventDefault(); onNavigate('locations'); }}>{lnk.locations}</a>
              <a href="/how-it-works"  onClick={e => { e.preventDefault(); onNavigate('how-it-works'); }}>{lnk.howItWorks}</a>
              <a href="/passes"        onClick={e => { e.preventDefault(); onNavigate('passes'); }}>{lnk.membershipPasses}</a>
              <a href="/community"     onClick={e => { e.preventDefault(); onNavigate('community'); }}>{lnk.community}</a>
              <a href="/faq"           onClick={e => { e.preventDefault(); onNavigate('faq'); }}>{lnk.faq}</a>
            </div>
          </div>

          <div className="lc-footer-col">
            <h4 className="lc-footer-col-title">{t('footer.company_title', 'Company')}</h4>
            <div className="lc-footer-col-links">
              <a href="/contact" onClick={e => { e.preventDefault(); openContactModal(); }}>{lnk.forBusiness}</a>
              <a href="/contact" onClick={e => { e.preventDefault(); openContactModal(); }}>{lnk.contact}</a>
              <a href="/privacy" onClick={e => { e.preventDefault(); onNavigate('privacy'); }}>{lnk.privacy}</a>
              <a href="/terms"   onClick={e => { e.preventDefault(); onNavigate('terms'); }}>{lnk.terms}</a>
              <a href="/privacy" onClick={e => { e.preventDefault(); onNavigate('privacy'); }}>{lnk.cookies}</a>
            </div>
          </div>

          <div className="lc-footer-col">
            <h4 className="lc-footer-col-title">{t('footer.contact_title', 'Contact')}</h4>
            <div className="lc-footer-col-links">
              <a href={`mailto:${t('contact.email', 'demo@gmail.com')}`}>{t('contact.email', 'demo@gmail.com')}</a>
              <a href="#instagram" onClick={e => e.preventDefault()}>Instagram</a>
              <a href="#facebook"  onClick={e => e.preventDefault()}>Facebook</a>
              <a href={`tel:${t('contact.phone', '+0000000000')}`}>{t('contact.phone', '+00 0000 000')}</a>
            </div>
          </div>

        </div>

        <div className="lc-footer-bottom">
          <p>{t('footer.copyright', '© 2026 Locals Choice. All rights reserved.')}</p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
