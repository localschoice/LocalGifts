import React, { useState } from 'react';
import { Check } from 'lucide-react';
import '../styles/DeleteAccountModal.css';
import { useDeleteAccount } from '../hooks/useAuth';
import { useLocale } from '../context/LocaleContext';

const REASON_OPTIONS = [
  { key: 'too_expensive', en: 'Too expensive',                    nl: 'Te duur' },
  { key: 'not_using',     en: "Not using it enough",               nl: 'Gebruik het te weinig' },
  { key: 'switching',     en: 'Switching to another service',      nl: 'Ik stap over naar een andere dienst' },
  { key: 'no_benefits',   en: "Couldn't find benefits I liked",    nl: 'Geen voordelen gevonden die ik leuk vond' },
  { key: 'privacy',       en: 'Privacy concerns',                  nl: 'Privacyzorgen' },
  { key: 'other',         en: 'Other',                             nl: 'Anders' },
];

const COPY = {
  en: {
    title: 'Delete account',
    desc: "This files a deletion request for admin review — your account won't be deleted immediately.",
    reasonLabel: 'Why are you leaving?',
    otherPlaceholder: 'Tell us why you\'re leaving...',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter your password',
    cancel: 'Cancel',
    submit: 'Delete account',
    submitting: 'Submitting…',
    pending: 'A deletion request for this account is already pending review.',
    close: 'Close',
    successTitle: 'Request submitted',
    successSub: 'Your account deletion request has been submitted and is pending admin review. Your account remains active until then.',
    genericError: 'Something went wrong. Please try again.',
    passwordError: 'Incorrect password',
  },
  nl: {
    title: 'Account verwijderen',
    desc: 'Hiermee dien je een verwijderingsverzoek in voor beoordeling door een beheerder — je account wordt niet direct verwijderd.',
    reasonLabel: 'Waarom stop je?',
    otherPlaceholder: 'Vertel ons waarom je stopt...',
    passwordLabel: 'Wachtwoord',
    passwordPlaceholder: 'Voer je wachtwoord in',
    cancel: 'Annuleren',
    submit: 'Account verwijderen',
    submitting: 'Verzenden…',
    pending: 'Er is al een verwijderingsverzoek voor dit account in behandeling.',
    close: 'Sluiten',
    successTitle: 'Verzoek ingediend',
    successSub: 'Je verzoek tot accountverwijdering is ingediend en wacht op beoordeling door een beheerder. Je account blijft actief tot die tijd.',
    genericError: 'Er is iets misgegaan. Probeer het opnieuw.',
    passwordError: 'Onjuist wachtwoord',
  },
};

const DeleteAccountModal = ({ onClose, onAccountNotFound }) => {
  const { locale } = useLocale();
  const lang = locale === 'nl' ? 'nl' : 'en';
  const c = COPY[lang];

  const [reasonKey, setReasonKey] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [alreadyPending, setAlreadyPending] = useState(false);
  const [genericError, setGenericError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const { mutate: deleteAccount, isPending } = useDeleteAccount();

  const handleClose = () => {
    onClose();
    setReasonKey('');
    setCustomReason('');
    setPassword('');
    setPasswordError('');
    setAlreadyPending(false);
    setGenericError('');
    setSubmitted(false);
  };

  const handleSubmit = () => {
    setPasswordError('');
    setAlreadyPending(false);
    setGenericError('');

    const selected = REASON_OPTIONS.find((o) => o.key === reasonKey);
    const reason = reasonKey === 'other' ? customReason.trim() : selected?.en || '';

    deleteAccount(
      { password, ...(reason && { reason }) },
      {
        onSuccess: () => setSubmitted(true),
        onError: (err) => {
          if (err.status === 401) {
            setPasswordError(err.data?.message || c.passwordError);
          } else if (err.status === 409) {
            setAlreadyPending(true);
          } else if (err.status === 404) {
            onAccountNotFound && onAccountNotFound();
          } else {
            setGenericError(err.data?.message || c.genericError);
          }
        },
      }
    );
  };

  return (
    <div className="lc-dam-backdrop" onClick={handleClose}>
      <div className="lc-dam-sheet" onClick={(e) => e.stopPropagation()}>
        {submitted ? (
          <div className="lc-dam-success">
            <div className="lc-dam-success-icon"><Check size={28} strokeWidth={3} /></div>
            <h2 className="lc-dam-success-title">{c.successTitle}</h2>
            <p className="lc-dam-success-sub">{c.successSub}</p>
            <button type="button" className="lc-dam-btn lc-dam-btn--primary" onClick={handleClose}>
              {c.close}
            </button>
          </div>
        ) : (
          <>
            <div className="lc-dam-header">
              <div className="lc-dam-handle" />
              <h3 className="lc-dam-title">{c.title}</h3>
              <p className="lc-dam-desc">{c.desc}</p>
            </div>

            <div className="lc-dam-body">
              {alreadyPending ? (
                <p className="lc-dam-notice">{c.pending}</p>
              ) : (
                <>
                  <div className="lc-dam-field">
                    <label className="lc-dam-label">{c.reasonLabel}</label>
                    <div className="lc-dam-reasons">
                      {REASON_OPTIONS.map((opt) => (
                        <button
                          type="button"
                          key={opt.key}
                          className={`lc-dam-reason${reasonKey === opt.key ? ' lc-dam-reason--active' : ''}`}
                          onClick={() => setReasonKey(opt.key)}
                        >
                          {opt[lang]}
                        </button>
                      ))}
                    </div>
                    {reasonKey === 'other' && (
                      <textarea
                        className="lc-dam-textarea"
                        placeholder={c.otherPlaceholder}
                        value={customReason}
                        onChange={(e) => setCustomReason(e.target.value)}
                        autoFocus
                      />
                    )}
                  </div>

                  <div className="lc-dam-field">
                    <label className="lc-dam-label">{c.passwordLabel}</label>
                    <input
                      type="password"
                      className={`lc-dam-input${passwordError ? ' lc-dam-input--error' : ''}`}
                      placeholder={c.passwordPlaceholder}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    {passwordError && <span className="lc-dam-field-error">{passwordError}</span>}
                  </div>

                  {genericError && <p className="lc-dam-api-error">{genericError}</p>}
                </>
              )}
            </div>

            <div className="lc-dam-footer">
              <div className="lc-dam-actions">
                <button type="button" className="lc-dam-btn lc-dam-btn--ghost" onClick={handleClose}>
                  {alreadyPending ? c.close : c.cancel}
                </button>
                {!alreadyPending && (
                  <button
                    type="button"
                    className="lc-dam-btn lc-dam-btn--danger"
                    onClick={handleSubmit}
                    disabled={isPending || !password.trim()}
                  >
                    {isPending ? c.submitting : c.submit}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default DeleteAccountModal;
