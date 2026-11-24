import React, { useState } from 'react';
import { Check } from 'lucide-react';
import '../styles/ContactModal.css';
import { useContact } from '../hooks/useContact';
import { useContactModal } from '../context/ContactModalContext';
import { useCmsPage } from '../hooks/useCms';

const ContactModal = () => {
  const { isOpen, close } = useContactModal();
  const [form, setForm] = useState({ name: '', email: '', phone: '', message: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);

  const t = useCmsPage('contact');
  const { mutate: sendMessage, isPending, error: apiError } = useContact();

  if (!isOpen) return null;

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleClose = () => {
    close();
    setSubmitted(false);
    setFieldErrors({});
    setForm({ name: '', email: '', phone: '', message: '' });
  };

  const validate = () => {
    const errors = {};
    if (!form.name.trim())    errors.name    = 'Name is required';
    if (!form.email.trim())   errors.email   = 'Email is required';
    if (!form.message.trim()) errors.message = 'Message is required';
    return errors;
  };

  const handleSubmit = () => {
    const errors = validate();
    if (Object.keys(errors).length > 0) { setFieldErrors(errors); return; }
    setFieldErrors({});
    sendMessage(
      { name: form.name.trim(), email: form.email.trim(), message: form.message.trim(), ...(form.phone.trim() && { phone: form.phone.trim() }) },
      {
        onSuccess: () => {
          setSubmitted(true);
          setForm({ name: '', email: '', phone: '', message: '' });
        },
      }
    );
  };

  return (
    <div className="lc-cm-backdrop" onClick={handleClose}>
      <div className="lc-cm-sheet" onClick={(e) => e.stopPropagation()}>
        {submitted ? (
          <div className="lc-cm-success">
            <div className="lc-cm-success-icon"><Check size={28} strokeWidth={3} /></div>
            <h2 className="lc-cm-success-title">Message sent!</h2>
            <p className="lc-cm-success-sub">Thanks for reaching out. We'll get back to you as soon as possible.</p>
            <button type="button" className="lc-cm-submit" onClick={handleClose}>
              Close
            </button>
          </div>
        ) : (
          <>
            <div className="lc-cm-header">
              <div className="lc-cm-handle" />
              <h2 className="lc-cm-title">{t('hero.title', 'Contact Us')}</h2>
              <p className="lc-cm-subtitle">{t('hero.subtitle', 'Get in touch with our team, business inquiries, or general questions.')}</p>
            </div>

            <div className="lc-cm-body">
              <div className="lc-cm-field">
                <label className="lc-cm-label">{t('form.name_label', 'Full Name')}</label>
                <input
                  type="text" name="name"
                  className={`lc-cm-input${fieldErrors.name ? ' lc-cm-input--error' : ''}`}
                  placeholder={t('form.name_placeholder', 'John Smith')}
                  value={form.name} onChange={handleChange}
                />
                {fieldErrors.name && <span className="lc-cm-field-error">{fieldErrors.name}</span>}
              </div>

              <div className="lc-cm-field">
                <label className="lc-cm-label">{t('form.email_label', 'Email Address')}</label>
                <input
                  type="email" name="email"
                  className={`lc-cm-input${fieldErrors.email ? ' lc-cm-input--error' : ''}`}
                  placeholder={t('form.email_placeholder', 'abc@gmail.com')}
                  value={form.email} onChange={handleChange}
                />
                {fieldErrors.email && <span className="lc-cm-field-error">{fieldErrors.email}</span>}
              </div>

              <div className="lc-cm-field">
                <label className="lc-cm-label">{t('form.phone_label', 'Phone Number')}</label>
                <input
                  type="tel" name="phone"
                  className="lc-cm-input"
                  placeholder={t('form.phone_placeholder', '+1 2938579403')}
                  value={form.phone} onChange={handleChange}
                />
              </div>

              <div className="lc-cm-field">
                <label className="lc-cm-label">{t('form.message_label', 'Your Message')}</label>
                <textarea
                  name="message"
                  className={`lc-cm-textarea${fieldErrors.message ? ' lc-cm-input--error' : ''}`}
                  placeholder="Write your message here..."
                  value={form.message} onChange={handleChange}
                />
                {fieldErrors.message && <span className="lc-cm-field-error">{fieldErrors.message}</span>}
              </div>
            </div>

            <div className="lc-cm-footer">
              {apiError && <p className="lc-cm-api-error">{apiError.message || 'Something went wrong. Please try again.'}</p>}
              <button type="button" className="lc-cm-submit" onClick={handleSubmit} disabled={isPending}>
                {isPending ? 'Sending…' : t('form.submit_label', 'Send Message')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default ContactModal;
