import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Check, X } from 'lucide-react';
import '../styles/Membership.css';
import { useCheckout, useCodePreview } from '../hooks/useCheckout';
import { useLocale } from '../context/LocaleContext';
import { useCmsPage } from '../hooks/useCms';
import { mergePassTypes, DEFAULT_PASS_TYPE } from '../constants/passes';
import { useMe } from '../hooks/useAuth';
import { usePassTypes } from '../hooks/usePasses';
import { safeGet, safeSet } from '../lib/safeStorage';

const ANNUAL_MONTHLY_INITIAL_PRICE = 6;

function useAnimatedNumber(target, duration = 700) {
  const [value, setValue]   = useState(target);
  const valueRef            = useRef(target);
  const rafRef              = useRef(null);

  useEffect(() => {
    const from = valueRef.current;
    const to   = target;
    if (Math.abs(from - to) < 0.001) return;
    cancelAnimationFrame(rafRef.current);
    const startTime = performance.now();
    const tick = (now) => {
      const t       = Math.min((now - startTime) / duration, 1);
      const eased   = 1 - Math.pow(1 - t, 3);
      const current = from + (to - from) * eased;
      valueRef.current = current;
      setValue(current);
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
      else        valueRef.current = to;
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target, duration]);

  return value;
}

const Membership = ({ onNavigate, selectedPass }) => {
  const [fullName, setFullName]           = useState('');
  const [email, setEmail]                 = useState('');
  const [phone, setPhone]                 = useState('');
  const [referralCode, setReferralCode]   = useState('');
  const [debouncedCode, setDebouncedCode] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [fieldErrors, setFieldErrors]     = useState({});
  const [billingOption, setBillingOption] = useState('monthly'); // only relevant for pass_type '1year'

  const { locale } = useLocale();
  const t          = useCmsPage('checkout');
  const { mutate: initiateCheckout, isPending, error: apiError } = useCheckout();
  const { data: user } = useMe();

  useEffect(() => {
    if (user?.name)  setFullName(prev => prev || user.name);
    if (user?.email) setEmail(prev => prev || user.email);
  }, [user]);

  // Pre-fill referral/partner code — customer referral takes priority per API rules
  useEffect(() => {
    const ref     = safeGet('lc_referral_code');
    const partner = safeGet('lc_partner_code');
    const code    = ref || partner;
    if (code) setReferralCode(code);
  }, []);

  const { data: passTypesData, isLoading: passesLoading } = usePassTypes();
  const passCatalog = passTypesData ? mergePassTypes(passTypesData.pass_types) : [];

  const passType = selectedPass?.type || DEFAULT_PASS_TYPE;
  const pass     = selectedPass || passCatalog.find(p => p.type === passType) || null;
  const priceNum = pass?.priceValue ?? 0;
  const isAnnual = passType === '1year';
  // What actually gets charged now: the annual pass has a monthly-billing option that
  // starts at €6 instead of the full €72 sticker price — everything else charges its
  // full listed price.
  const billingBasis = isAnnual
    ? (billingOption === 'full' ? priceNum : ANNUAL_MONTHLY_INITIAL_PRICE)
    : priceNum;

  useEffect(() => {
    if (!referralCode.trim()) { setDebouncedCode(''); return; }
    const timer = setTimeout(() => setDebouncedCode(referralCode.trim()), 800);
    return () => clearTimeout(timer);
  }, [referralCode]);

  const { data: preview, isFetching: isValidating } = useCodePreview(
    debouncedCode,
    passType,
    isAnnual ? billingOption : undefined,
  );
  const isChecking   = referralCode.trim() && (referralCode.trim() !== debouncedCode || isValidating);
  const validPreview = preview?.valid ? preview : null;

  const targetPrice   = validPreview ? validPreview.discounted_price_cents / 100 : billingBasis;
  const animatedTotal = useAnimatedNumber(targetPrice);

  const discountAmount = validPreview
    ? ((validPreview.original_price_cents - validPreview.discounted_price_cents) / 100).toFixed(2)
    : null;

  const validate = () => {
    const errors = {};
    if (!fullName.trim())  errors.fullName = t('errors.name_required', 'Full name is required');
    if (!email.trim())     errors.email    = t('errors.email_required', 'Email address is required');
    if (!termsAccepted)    errors.terms    = t('errors.terms_required', 'You must accept the terms & conditions');
    return errors;
  };

  const handleSubmit = () => {
    const errors = validate();
    if (Object.keys(errors).length > 0) { setFieldErrors(errors); return; }
    setFieldErrors({});
    const payload = { name: fullName.trim(), email: email.trim(), pass_type: passType, terms_accepted_at: new Date().toISOString(), locale };
    if (isAnnual) payload.billing_option = billingOption;
    if (referralCode.trim()) {
      if (validPreview?.code_type === 'partner') payload.partner_code  = referralCode.trim();
      else                                        payload.referral_code = referralCode.trim();
    }
    safeSet('lc_pending_checkout', JSON.stringify({
      passName:  pass.name,
      passType,
      billingOption: isAnnual ? billingOption : null,
      pricePaid: targetPrice,
    }), window.sessionStorage);
    initiateCheckout(payload);
  };

  const codeInputClass = [
    'lc-mem-input',
    validPreview ? 'lc-mem-input--valid' : '',
    preview && !preview.valid && !isChecking && debouncedCode ? 'lc-mem-input--error' : '',
  ].filter(Boolean).join(' ');

  if (!pass) {
    return (
      <main className="lc-mem-page">
        <div className="lc-mem-inner">
          <div className="lc-mem-head">
            <button className="lc-mem-back-btn" onClick={() => onNavigate('passes')} aria-label="Back">
              <ArrowLeft size={22} strokeWidth={2} />
            </button>
            <h1 className="lc-mem-title">{t('hero.title', 'Complete Your membership')}</h1>
          </div>
          {passesLoading ? (
            <p className="lc-mem-status">{t('summary.loading', 'Loading pass details…')}</p>
          ) : (
            <p className="lc-mem-status lc-mem-status--error">
              {t('errors.pass_load_failed', "Couldn't load pass details. Please go back and pick a pass again.")}
            </p>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="lc-mem-page">
      <div className="lc-mem-inner">

        {/* ── PAGE HEADER ───────────────────────────────────── */}
        <div className="lc-mem-head">
          <button className="lc-mem-back-btn" onClick={() => onNavigate('passes')} aria-label="Back">
            <ArrowLeft size={22} strokeWidth={2} />
          </button>
          <h1 className="lc-mem-title">{t('hero.title', 'Complete Your membership')}</h1>
        </div>
        <p className="lc-mem-subtitle">{t('hero.subtitle', 'Your Digital pass will be activated immediately after successful payment.')}</p>

        {/* ── ORDER SUMMARY ─────────────────────────────────── */}
        <section className="lc-mem-card lc-mem-pass-card">
          <div className="lc-mem-pass-header">
            <span className="lc-mem-pass-name">{pass.name}</span>
            {pass.featured && <span className="lc-mem-popular-badge">{t('summary.badge_featured', 'Most chosen')}</span>}
          </div>
          <p className="lc-mem-pass-tagline">{pass.tagline}</p>
          <div className="lc-mem-pass-price-row">
            <span className="lc-mem-pass-price">{pass.price}</span>
            <span className="lc-mem-pass-validity">{pass.validity}</span>
          </div>
          <div className="lc-mem-pass-divider" />
          <button className="lc-mem-change-btn" onClick={() => onNavigate('passes')}>
            {t('summary.change_pass_label', 'Change Pass')}
          </button>
        </section>

        {/* ── ANNUAL BILLING OPTION ─────────────────────────── */}
        {isAnnual && (
          <section className="lc-mem-card lc-mem-billing-card">
            <h2 className="lc-mem-card-title">{t('billing.title', 'How do you want to pay?')}</h2>
            <div className="lc-mem-billing-options">
              <button
                type="button"
                className={`lc-mem-billing-option${billingOption === 'monthly' ? ' lc-mem-billing-option--selected' : ''}`}
                onClick={() => setBillingOption('monthly')}
              >
                <span className="lc-mem-billing-option-label">{t('billing.monthly_label', 'Monthly')}</span>
                <span className="lc-mem-billing-option-desc">
                  {t('billing.monthly_desc', `€${ANNUAL_MONTHLY_INITIAL_PRICE} now, then billed monthly`)}
                </span>
              </button>
              <button
                type="button"
                className={`lc-mem-billing-option${billingOption === 'full' ? ' lc-mem-billing-option--selected' : ''}`}
                onClick={() => setBillingOption('full')}
              >
                <span className="lc-mem-billing-option-label">{t('billing.full_label', 'Pay in full')}</span>
                <span className="lc-mem-billing-option-desc">
                  {t('billing.full_desc', `€${priceNum.toFixed(0)} one-time`)}
                </span>
              </button>
            </div>
          </section>
        )}

        {/* ── PRICING ───────────────────────────────────────── */}
        <section className="lc-mem-card lc-mem-pricing">
          <div className="lc-mem-pricing-row">
            <span className="lc-mem-pricing-label">
              {isAnnual
                ? (billingOption === 'full'
                  ? t('summary.original_price_label', 'Pass Price')
                  : t('summary.due_now_label', 'Due now'))
                : t('summary.original_price_label', 'Pass Price')}
            </span>
            <span className={`lc-mem-pricing-value${validPreview ? ' lc-mem-pricing-value--struck' : ''}`}>€{billingBasis.toFixed(2)}</span>
          </div>
          {validPreview && (
            <div className="lc-mem-pricing-row lc-mem-discount-row">
              <span className="lc-mem-discount-badge">
                <Check size={12} strokeWidth={3} />
                {validPreview.code_type === 'partner' ? 'Partner' : 'Referral'} {t('summary.discount_label', 'discount')}
                &nbsp;({validPreview.discount_percent}% off)
              </span>
              <span className="lc-mem-discount-amount">-€{discountAmount}</span>
            </div>
          )}
          <div className="lc-mem-pricing-divider" />
          <div className="lc-mem-pricing-row lc-mem-pricing-total-row">
            <span className="lc-mem-pricing-label">{t('summary.total_label', 'Total')}</span>
            <span className={`lc-mem-total-amount${validPreview ? ' lc-mem-total-amount--discounted' : ''}`}>
              €{animatedTotal.toFixed(2)}
            </span>
          </div>
          {isAnnual && billingOption === 'monthly' && (
            <p className="lc-mem-billing-note">
              {t('billing.recurring_note', 'Then billed monthly. Cancel anytime.')}
            </p>
          )}
        </section>

        {/* ── CUSTOMER INFORMATION ──────────────────────────── */}
        <section className="lc-mem-card lc-mem-info-card">
          <h2 className="lc-mem-card-title">{t('form.title', 'Customer Information')}</h2>
          <div className="lc-mem-fields">
            <div className="lc-mem-field">
              <label className="lc-mem-label">{t('form.name_label', 'Full name')}</label>
              <input type="text" className={`lc-mem-input${fieldErrors.fullName ? ' lc-mem-input--error' : ''}`}
                placeholder={t('form.name_placeholder', 'Enter your full name')}
                value={fullName} onChange={e => setFullName(e.target.value)} />
              {fieldErrors.fullName && <span className="lc-mem-field-error">{fieldErrors.fullName}</span>}
            </div>
            <div className="lc-mem-field">
              <label className="lc-mem-label">{t('form.email_label', 'Email Address')}</label>
              <input type="email" className={`lc-mem-input${fieldErrors.email ? ' lc-mem-input--error' : ''}`}
                placeholder={t('form.email_placeholder', 'Enter your email address')}
                value={email} onChange={e => setEmail(e.target.value)} />
              {fieldErrors.email && <span className="lc-mem-field-error">{fieldErrors.email}</span>}
            </div>
            <div className="lc-mem-field">
              <label className="lc-mem-label">{t('form.phone_label', 'Phone Number')}</label>
              <input type="tel" className="lc-mem-input"
                placeholder={t('form.phone_placeholder', '+1 9475893022')}
                value={phone} onChange={e => setPhone(e.target.value)} />
            </div>
            <div className="lc-mem-field">
              <label className="lc-mem-label">{t('form.referral_label', 'Referral Code')}</label>
              <div className="lc-mem-code-wrap">
                <input type="text" className={codeInputClass}
                  placeholder={t('form.referral_placeholder', 'Enter referral code (optional)')}
                  value={referralCode} onChange={e => setReferralCode(e.target.value)} />
                {referralCode.trim() && (
                  <span className="lc-mem-code-indicator">
                    {isChecking && <span className="lc-mem-code-spinner" />}
                    {!isChecking && validPreview && <Check size={16} strokeWidth={3} className="lc-mem-code-check" />}
                    {!isChecking && preview && !preview.valid && debouncedCode && <X size={16} strokeWidth={3} className="lc-mem-code-cross" />}
                  </span>
                )}
              </div>
              {!isChecking && preview && !preview.valid && debouncedCode && (
                <span className="lc-mem-field-error">{preview.error || t('errors.invalid_code', 'Invalid code')}</span>
              )}
            </div>
          </div>
        </section>

        {/* ── PAYMENT METHOD ────────────────────────────────── */}
        <section className="lc-mem-card lc-mem-payment-card">
          <h2 className="lc-mem-card-title">{t('form.payment_title', 'Payment Method')}</h2>
          <p className="lc-mem-payment-note">{t('form.payment_note', 'You will be redirected to a secure Mollie checkout page to complete payment.')}</p>
        </section>

        {/* ── TERMS + PAY ───────────────────────────────────── */}
        <div className="lc-mem-terms">
          <label className="lc-mem-terms-label">
            <input type="checkbox" className="lc-mem-terms-checkbox" checked={termsAccepted} onChange={e => setTermsAccepted(e.target.checked)} />
            <span>{t('terms.agree_prefix', 'I agree to the')} <button type="button" className="lc-mem-terms-link">{t('terms.link_label', 'Terms & Conditions')}</button></span>
          </label>
          {fieldErrors.terms && <span className="lc-mem-field-error">{fieldErrors.terms}</span>}
        </div>

        {apiError && <p className="lc-mem-api-error">{apiError.message || t('errors.generic', 'Something went wrong. Please try again.')}</p>}

        <button className="lc-mem-pay-btn" onClick={handleSubmit} disabled={isPending}>
          {isPending ? t('pay.loading_label', 'Redirecting to payment…') : t('summary.cta_label', 'Complete Payment')}
        </button>

      </div>
    </main>
  );
};

export default Membership;
