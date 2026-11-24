import React, { useState, useEffect } from 'react';
import { useResetPassword } from '../hooks/useAuth';
import { useAuthModal } from '../context/AuthContext';
import '../styles/AuthModal.css';

const ResetPassword = ({ onNavigate }) => {
  const [accessToken, setAccessToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm]   = useState('');
  const [fieldError, setFieldError] = useState('');
  const [done, setDone]         = useState(false);

  const { mutate: resetPassword, isPending, error: apiError } = useResetPassword();
  const { open } = useAuthModal();

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const token = hash.get('access_token');
    const type  = hash.get('type');
    if (token && type === 'recovery') {
      setAccessToken(token);
    }
  }, []);

  const handleSubmit = (ev) => {
    ev.preventDefault();
    if (!password.trim())          { setFieldError('Password is required'); return; }
    if (password.length < 8)       { setFieldError('Password must be at least 8 characters'); return; }
    if (password !== confirm)      { setFieldError('Passwords do not match'); return; }
    setFieldError('');
    resetPassword(
      { access_token: accessToken, password },
      { onSuccess: () => setDone(true) }
    );
  };

  const apiMessage =
    apiError?.status === 400
      ? apiError?.data?.error || 'The reset link is invalid or has expired.'
      : apiError?.message || null;

  if (!accessToken) {
    return (
      <main className="lc-reset-page">
        <div className="lc-auth-modal lc-reset-card">
          <div className="lc-auth-logo-wrap">
            <img src="/logo-without-text-white-stripe.png" alt="Locals Choice" className="lc-auth-logo" />
          </div>
          <h2 className="lc-auth-title">Invalid link</h2>
          <p className="lc-auth-subtitle">This reset link is missing a token. Please request a new one.</p>
          <p className="lc-auth-switch" style={{ marginTop: '1.5rem' }}>
            <button type="button" className="lc-auth-switch-btn" onClick={() => { open('forgot-password'); onNavigate('home'); }}>
              Request a new link
            </button>
          </p>
        </div>
      </main>
    );
  }

  if (done) {
    return (
      <main className="lc-reset-page">
        <div className="lc-auth-modal lc-reset-card">
          <div className="lc-auth-logo-wrap">
            <img src="/logo-without-text-white-stripe.png" alt="Locals Choice" className="lc-auth-logo" />
          </div>
          <h2 className="lc-auth-title">Password updated</h2>
          <p className="lc-auth-subtitle">Your password has been reset. You can now log in.</p>
          <p className="lc-auth-switch" style={{ marginTop: '1.5rem' }}>
            <button
              type="button"
              className="lc-auth-submit"
              onClick={() => { open('login'); onNavigate('home'); }}
            >
              Log In
            </button>
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="lc-reset-page">
      <div className="lc-auth-modal lc-reset-card">
        <div className="lc-auth-logo-wrap">
          <img src="/logo-without-text-white-stripe.png" alt="Locals Choice" className="lc-auth-logo" />
        </div>
        <h2 className="lc-auth-title">Choose a new password</h2>
        <p className="lc-auth-subtitle">Must be at least 8 characters.</p>

        <form className="lc-auth-form" onSubmit={handleSubmit} noValidate>
          <div className="lc-auth-field">
            <label className="lc-auth-label">New Password</label>
            <input
              type="password"
              className={`lc-auth-input${fieldError ? ' lc-auth-input--error' : ''}`}
              placeholder="Min. 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <div className="lc-auth-field">
            <label className="lc-auth-label">Confirm Password</label>
            <input
              type="password"
              className={`lc-auth-input${fieldError ? ' lc-auth-input--error' : ''}`}
              placeholder="Repeat your password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
            {fieldError && <span className="lc-auth-field-error">{fieldError}</span>}
          </div>

          {apiMessage && <p className="lc-auth-api-error">{apiMessage}</p>}

          <button type="submit" className="lc-auth-submit" disabled={isPending}>
            {isPending ? 'Updating…' : 'Set New Password'}
          </button>
        </form>
      </div>
    </main>
  );
};

export default ResetPassword;
