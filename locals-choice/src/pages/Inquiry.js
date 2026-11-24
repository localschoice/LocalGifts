import React, { useState } from 'react';
import '../styles/Home.css';
import '../styles/Contact.css';
import { useInquiry } from '../hooks/useInquiry';

const BUSINESS_TYPES = [
  'Restaurant',
  'Bar & Café',
  'Wellness & Spa',
  'Fitness & Sports',
  'Retail',
  'Entertainment',
  'Hotel & Accommodation',
  'Other',
];

const SectionBadge = ({ text }) => (
  <div className="lc-section-badge">
    <div className="lc-badge-icon"><img src="/logo-without-text-white-stripe.png" alt="LC" /></div>
    <div className="lc-badge-pill"><span>{text}</span></div>
  </div>
);

const Inquiry = ({ onNavigate }) => {
  const [form, setForm] = useState({
    business_name: '',
    contact_name: '',
    email: '',
    phone: '',
    business_type: '',
    message: '',
    website: '', // honeypot — must stay empty
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);

  const { mutate: sendInquiry, isPending, error: apiError } = useInquiry();

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const validate = () => {
    const errors = {};
    if (!form.business_name.trim()) errors.business_name = 'Business name is required';
    if (!form.contact_name.trim())  errors.contact_name  = 'Contact name is required';
    if (!form.email.trim())         errors.email         = 'Email is required';
    if (!form.message.trim())       errors.message       = 'Message is required';
    return errors;
  };

  const handleSubmit = () => {
    const errors = validate();
    if (Object.keys(errors).length > 0) { setFieldErrors(errors); return; }
    setFieldErrors({});

    const payload = {
      business_name: form.business_name.trim(),
      contact_name:  form.contact_name.trim(),
      email:         form.email.trim(),
      message:       form.message.trim(),
      source:        'partner',
      website:       form.website, // honeypot
      ...(form.phone.trim()         && { phone:         form.phone.trim() }),
      ...(form.business_type.trim() && { business_type: form.business_type.trim() }),
    };

    sendInquiry(payload, {
      onSuccess: () => {
        setSubmitted(true);
        setForm({ business_name: '', contact_name: '', email: '', phone: '', business_type: '', message: '', website: '' });
      },
    });
  };

  return (
    <main className="lc-contact-page">
      <section className="lc-contact-section">
        <div className="lc-contact-header">
          <SectionBadge text="Partner Inquiry" />
          <h1 className="lc-contact-title">Become a Partner</h1>
          <p className="lc-contact-subtitle">
            Interested in joining Locals Choice? Fill in your details and our team will be in touch.
          </p>
        </div>

        {submitted ? (
          <div className="lc-contact-success">
            <div className="lc-contact-success-icon">✓</div>
            <h2 className="lc-contact-success-title">Inquiry received!</h2>
            <p className="lc-contact-success-sub">Thanks for your interest. We'll review your inquiry and get back to you shortly.</p>
            <button className="lc-contact-submit" style={{ marginTop: 24 }} onClick={() => setSubmitted(false)}>
              Submit another inquiry
            </button>
          </div>
        ) : (
          <div className="lc-contact-form-wrap">

            {/* honeypot — hidden from real users */}
            <input
              type="text"
              name="website"
              value={form.website}
              onChange={handleChange}
              style={{ display: 'none' }}
              tabIndex={-1}
              autoComplete="off"
            />

            <div className="lc-contact-row">
              <div className="lc-contact-field">
                <label className="lc-contact-label">Business Name</label>
                <input
                  type="text" name="business_name"
                  className={`lc-contact-input${fieldErrors.business_name ? ' lc-contact-input--error' : ''}`}
                  placeholder="Café De Hoek"
                  value={form.business_name} onChange={handleChange}
                />
                {fieldErrors.business_name && <span className="lc-contact-field-error">{fieldErrors.business_name}</span>}
              </div>
              <div className="lc-contact-field">
                <label className="lc-contact-label">Contact Name</label>
                <input
                  type="text" name="contact_name"
                  className={`lc-contact-input${fieldErrors.contact_name ? ' lc-contact-input--error' : ''}`}
                  placeholder="Jan de Vries"
                  value={form.contact_name} onChange={handleChange}
                />
                {fieldErrors.contact_name && <span className="lc-contact-field-error">{fieldErrors.contact_name}</span>}
              </div>
            </div>

            <div className="lc-contact-row">
              <div className="lc-contact-field">
                <label className="lc-contact-label">Email Address</label>
                <input
                  type="email" name="email"
                  className={`lc-contact-input${fieldErrors.email ? ' lc-contact-input--error' : ''}`}
                  placeholder="jan@cafedehoek.nl"
                  value={form.email} onChange={handleChange}
                />
                {fieldErrors.email && <span className="lc-contact-field-error">{fieldErrors.email}</span>}
              </div>
              <div className="lc-contact-field">
                <label className="lc-contact-label">Phone Number <span style={{ opacity: 0.5, fontWeight: 400 }}>(optional)</span></label>
                <input
                  type="tel" name="phone"
                  className="lc-contact-input"
                  placeholder="+31 20 123 4567"
                  value={form.phone} onChange={handleChange}
                />
              </div>
            </div>

            <div className="lc-contact-row">
              <div className="lc-contact-field">
                <label className="lc-contact-label">Business Type <span style={{ opacity: 0.5, fontWeight: 400 }}>(optional)</span></label>
                <select
                  name="business_type"
                  className="lc-contact-input"
                  value={form.business_type} onChange={handleChange}
                >
                  <option value="">Select a type…</option>
                  {BUSINESS_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="lc-contact-field lc-contact-field--full">
              <label className="lc-contact-label">Message</label>
              <textarea
                name="message"
                className={`lc-contact-textarea${fieldErrors.message ? ' lc-contact-input--error' : ''}`}
                placeholder="Tell us about your business and why you'd like to join Locals Choice…"
                value={form.message} onChange={handleChange}
              />
              {fieldErrors.message && <span className="lc-contact-field-error">{fieldErrors.message}</span>}
            </div>

            {apiError && (
              <p className="lc-contact-api-error">
                {apiError?.data?.errors
                  ? Object.values(apiError.data.errors).join(' ')
                  : apiError.message || 'Something went wrong. Please try again.'}
              </p>
            )}

            <button className="lc-contact-submit" onClick={handleSubmit} disabled={isPending}>
              {isPending ? 'Sending…' : 'Send Inquiry'}
            </button>
          </div>
        )}
      </section>

      <section className="lc-loc-cta-section">
        <div className="lc-loc-cta-card" style={{ backgroundImage: "url('/images/cta-bg.png')" }}>
          <img src="/images/mask.png" alt="" className="lc-loc-cta-mask-bg" />
          <div className="lc-loc-cta-left">
            <img src="/images/vector.png" alt="LC" className="lc-loc-cta-vector-icon" />
            <h2 className="lc-loc-cta-title">Exclusive local rewards await</h2>
            <p className="lc-loc-cta-subtitle">From cafés to wellness studios, enjoy handpicked benefits at the city's best spots.</p>
            <div className="lc-loc-cta-buttons">
              <button className="lc-loc-cta-btn-white">Learn More</button>
              <button className="lc-loc-cta-btn-gold" onClick={() => onNavigate('passes')}>Become a Member</button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};

export default Inquiry;
