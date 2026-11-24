import React, { useState, useEffect } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import '../styles/PassesSelect.css';
import { useCmsPage } from '../hooks/useCms';
import { useMe, useCustomerPass } from '../hooks/useAuth';
import { usePassByToken, usePassTypes } from '../hooks/usePasses';
import { mergePassTypes, DEFAULT_PASS_TYPE } from '../constants/passes';
import { safeGet } from '../lib/safeStorage';

const PASS_TOKEN_KEY = 'lc_pass_token';

function getTokenFromUrl() {
  return new URLSearchParams(window.location.search).get('token');
}

const Passes = ({ onNavigate }) => {
  const [selectedType, setSelectedType] = useState(DEFAULT_PASS_TYPE);
  const tPass = useCmsPage('pass');
  const t = useCmsPage('passes');

  const { data: passTypesData, isLoading: passesLoading, isError: passesError } = usePassTypes();
  const passCatalog = passTypesData ? mergePassTypes(passTypesData.pass_types) : [];

  const PASS_SELECT_FEATURES = [
    t('select.feature_1', 'Direct Benefits at local venues'),
    t('select.feature_2', 'Scan QR on location'),
    t('select.feature_3', 'Order Direct with no commission'),
    t('select.feature_4', 'Unique local Experiences'),
    t('select.feature_5', 'Support local businesses'),
  ];

  const { data: user } = useMe();
  const { data: customerPassData } = useCustomerPass({ enabled: !!user });
  const token = (() => {
    if (user && customerPassData?.secure_token) return customerPassData.secure_token;
    return safeGet(PASS_TOKEN_KEY) || getTokenFromUrl() || null;
  })();
  const { data: activePass } = usePassByToken(token);
  const activePassType = activePass?.status === 'Active' ? activePass.pass_type : null;

  useEffect(() => {
    if (activePassType) setSelectedType(activePassType);
  }, [activePassType]);

  const passes = passCatalog.map(({ type, name, tagline, validity, price, priceValue, featured, logoSrc }) => ({
    type,
    name:     tPass(`${type}.name`,    name),
    tagline:  tPass(`${type}.tagline`, tagline),
    validity: tPass(`${type}.validity`,validity),
    price,
    priceValue,
    featured,
    logoSrc,
    isActive: type === activePassType,
  }));

  const handleSelectPass = (pass) => {
    onNavigate('membership', null, { type: pass.type, name: pass.name, tagline: pass.tagline, price: pass.price, priceValue: pass.priceValue, validity: pass.validity, featured: pass.featured, logoSrc: pass.logoSrc });
  };

  const selectedPassData = passes.find(p => p.type === selectedType) || passes[0];

  return (
    <main className="ppsel-page">
      <div className="ppsel-wrap">

        <div className="ppsel-head">
          <button
            type="button"
            className="ppsel-back"
            aria-label="Back"
            onClick={() => onNavigate && onNavigate('my-pass')}
          >
            <ArrowLeft size={22} strokeWidth={2} />
          </button>
          <h1 className="ppsel-title">{t('select.header_title', 'My Pass')}</h1>
        </div>

        <h2 className="ppsel-subtitle">{t('select.subtitle', 'Choose your pass')}</h2>

        {passesLoading && (
          <p className="ppsel-status">{t('select.loading', 'Loading passes…')}</p>
        )}
        {passesError && (
          <p className="ppsel-status ppsel-status--error">
            {t('select.load_error', "Couldn't load passes. Please try again later.")}
          </p>
        )}

        {!passesLoading && !passesError && (
          <>
            <div className="ppsel-list">
              {passes.map((pass) => (
                <button
                  type="button"
                  key={pass.type}
                  className={`ppsel-card${selectedType === pass.type ? ' ppsel-card--selected' : ''}`}
                  onClick={() => setSelectedType(pass.type)}
                >
                  <div className="ppsel-card-body">
                    <div className="ppsel-card-name-row">
                      <span className="ppsel-card-name">{pass.name}</span>
                      {pass.isActive ? (
                        <span className="ppsel-card-badge ppsel-card-badge--active">{t('select.badge_active', 'Currently active')}</span>
                      ) : pass.featured && (
                        <span className="ppsel-card-badge">{t('select.badge_featured', 'Most chosen')}</span>
                      )}
                    </div>
                    <div className="ppsel-card-price">{pass.price}</div>
                    <div className="ppsel-card-tagline">{pass.tagline}.</div>
                  </div>
                  <span className={`ppsel-radio${selectedType === pass.type ? ' ppsel-radio--on' : ''}`} />
                </button>
              ))}
            </div>

            <ul className="ppsel-features">
              {PASS_SELECT_FEATURES.map((f) => (
                <li key={f}>
                  <Check size={15} strokeWidth={3} />
                  <span>{f}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              className="ppsel-cta"
              disabled={!selectedPassData}
              onClick={() => handleSelectPass(selectedPassData)}
            >
              {t('select.cta', 'View and buy pass')}
            </button>
          </>
        )}

        <div className="ppsel-existing">
          <h3 className="ppsel-existing-title">{t('select.existing_title', 'Already have a pass?')}</h3>
          <p className="ppsel-existing-sub">{t('select.existing_sub', 'View your pass details or use Benefits.')}</p>
          <button
            type="button"
            className="ppsel-existing-btn"
            onClick={() => onNavigate && onNavigate('my-pass')}
          >
            {t('select.existing_cta', 'Go to my pass')}
          </button>
        </div>

      </div>
    </main>
  );
};

export default Passes;
