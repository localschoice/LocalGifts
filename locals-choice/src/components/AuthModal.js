import React, { useState, useEffect } from 'react';
import '../styles/AuthModal.css';
import { useAuthModal } from '../context/AuthContext';
import { useLogin, useRegister, useForgotPassword } from '../hooks/useAuth';
import { useLocale } from '../context/LocaleContext';

const API_URL = process.env.REACT_APP_API_URL ?? 'http://localhost:3001';

const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M17.64 9.2045C17.64 8.5664 17.5827 7.9527 17.4764 7.3636H9V10.845H13.8436C13.635 11.9700 13.0009 12.9232 12.0477 13.5614V15.8195H14.9564C16.6582 14.2527 17.64 11.9455 17.64 9.2045Z" fill="#4285F4"/>
    <path d="M9 18C11.43 18 13.4673 17.1941 14.9564 15.8195L12.0477 13.5614C11.2418 14.1014 10.2109 14.4204 9 14.4204C6.65591 14.4204 4.67182 12.8372 3.96409 10.71H0.957275V13.0418C2.43818 15.9832 5.48182 18 9 18Z" fill="#34A853"/>
    <path d="M3.96409 10.71C3.78409 10.17 3.68182 9.5932 3.68182 9C3.68182 8.4068 3.78409 7.83 3.96409 7.29V4.9582H0.957275C0.347727 6.1732 0 7.5477 0 9C0 10.4523 0.347727 11.8268 0.957275 13.0418L3.96409 10.71Z" fill="#FBBC05"/>
    <path d="M9 3.5795C10.3214 3.5795 11.5077 4.0336 12.4405 4.9255L15.0218 2.3441C13.4632 0.8918 11.4259 0 9 0C5.48182 0 2.43818 2.0168 0.957275 4.9582L3.96409 7.29C4.67182 5.1627 6.65591 3.5795 9 3.5795Z" fill="#EA4335"/>
  </svg>
);

/* ── Login Form ──────────────────────────────────────── */
const LoginForm = ({ onSwitchTab, onSuccess }) => {
  const [form, setForm]   = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});

  const { mutate: login, isPending, error: apiError } = useLogin();

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const validate = () => {
    const e = {};
    if (!form.email.trim())    e.email    = 'Email is required';
    if (!form.password.trim()) e.password = 'Password is required';
    return e;
  };

  const handleSubmit = (ev) => {
    ev.preventDefault();
    const e = validate();
    if (Object.keys(e).length) { setErrors(e); return; }
    setErrors({});
    login(
      { email: form.email.trim(), password: form.password },
      { onSuccess }
    );
  };

  const oauthFailed = new URLSearchParams(window.location.search).get('error') === 'oauth_failed';

  const apiMessage =
    apiError?.status === 401
      ? 'Invalid credentials or unverified email. Check your inbox.'
      : apiError?.message || null;

  return (
    <form className="lc-auth-form" onSubmit={handleSubmit} noValidate>
      <div className="lc-auth-body">
        <div className="lc-auth-field">
          <label className="lc-auth-label">Email Address</label>
          <input
            type="email"
            name="email"
            className={`lc-auth-input${errors.email ? ' lc-auth-input--error' : ''}`}
            placeholder="alice@example.com"
            value={form.email}
            onChange={handleChange}
          />
          {errors.email && <span className="lc-auth-field-error">{errors.email}</span>}
        </div>

        <div className="lc-auth-field">
          <label className="lc-auth-label">Password</label>
          <input
            type="password"
            name="password"
            className={`lc-auth-input${errors.password ? ' lc-auth-input--error' : ''}`}
            placeholder="••••••••"
            value={form.password}
            onChange={handleChange}
          />
          {errors.password && <span className="lc-auth-field-error">{errors.password}</span>}
        </div>

        {apiMessage && <p className="lc-auth-api-error">{apiMessage}</p>}
        {oauthFailed && <p className="lc-auth-api-error">Google sign-in failed, please try again.</p>}

        <p className="lc-auth-switch lc-auth-switch--right">
          <button type="button" className="lc-auth-switch-btn" onClick={() => onSwitchTab('forgot-password')}>
            Forgot password?
          </button>
        </p>

        <div className="lc-auth-divider"><span>or</span></div>

        <button
          type="button"
          className="lc-auth-google-btn"
          onClick={() => { window.location.href = `${API_URL}/api/auth/google`; }}
        >
          <GoogleIcon />
          <span className="lc-auth-google-btn-text">Continue with Google</span>
        </button>

        <p className="lc-auth-switch">
          Don't have an account?{' '}
          <button type="button" className="lc-auth-switch-btn" onClick={() => onSwitchTab('register')}>
            Register
          </button>
        </p>
      </div>

      <div className="lc-auth-footer">
        <button type="submit" className="lc-auth-submit" disabled={isPending}>
          {isPending ? 'Logging in…' : 'Log In'}
        </button>
      </div>
    </form>
  );
};

/* ── Forgot Password Form ────────────────────────────── */
const ForgotPasswordForm = ({ onSwitchTab }) => {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [sent, setSent] = useState(false);

  const { mutate: forgotPassword, isPending, error: apiError } = useForgotPassword();

  const handleSubmit = (ev) => {
    ev.preventDefault();
    if (!email.trim()) { setFieldError('Email is required'); return; }
    setFieldError('');
    forgotPassword(
      { email: email.trim() },
      { onSuccess: () => setSent(true) }
    );
  };

  if (sent) {
    return (
      <div className="lc-auth-form">
        <div className="lc-auth-body">
          <p className="lc-auth-success-msg">
            If that email is registered, a reset link has been sent. Check your inbox.
          </p>
        </div>
        <div className="lc-auth-footer">
          <p className="lc-auth-switch">
            <button type="button" className="lc-auth-switch-btn" onClick={() => onSwitchTab('login')}>
              Back to Log In
            </button>
          </p>
        </div>
      </div>
    );
  }

  const apiMessage = apiError?.message || null;

  return (
    <form className="lc-auth-form" onSubmit={handleSubmit} noValidate>
      <div className="lc-auth-body">
        <div className="lc-auth-field">
          <label className="lc-auth-label">Email Address</label>
          <input
            type="email"
            className={`lc-auth-input${fieldError ? ' lc-auth-input--error' : ''}`}
            placeholder="alice@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {fieldError && <span className="lc-auth-field-error">{fieldError}</span>}
        </div>

        {apiMessage && <p className="lc-auth-api-error">{apiMessage}</p>}

        <p className="lc-auth-switch">
          <button type="button" className="lc-auth-switch-btn" onClick={() => onSwitchTab('login')}>
            Back to Log In
          </button>
        </p>
      </div>

      <div className="lc-auth-footer">
        <button type="submit" className="lc-auth-submit" disabled={isPending}>
          {isPending ? 'Sending…' : 'Send Reset Link'}
        </button>
      </div>
    </form>
  );
};

/* ── Register Form ───────────────────────────────────── */
const RegisterForm = ({ onSwitchTab }) => {
  const { locale } = useLocale();
  const [form, setForm]         = useState({ name: '', email: '', password: '' });
  const [errors, setErrors]     = useState({});
  const [registeredEmail, setRegisteredEmail] = useState('');

  const { mutate: register, isPending, error: registerError } = useRegister();

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const validate = () => {
    const e = {};
    if (!form.name.trim())                        e.name     = 'Name is required';
    if (!form.email.trim())                       e.email    = 'Email is required';
    if (!form.password.trim())                    e.password = 'Password is required';
    else if (form.password.length < 8)            e.password = 'Password must be at least 8 characters';
    return e;
  };

  const handleSubmit = (ev) => {
    ev.preventDefault();
    const e = validate();
    if (Object.keys(e).length) { setErrors(e); return; }
    setErrors({});
    register(
      { name: form.name.trim(), email: form.email.trim(), password: form.password, locale },
      { onSuccess: () => setRegisteredEmail(form.email.trim()) }
    );
  };

  if (registeredEmail) {
    return (
      <div className="lc-auth-form">
        <div className="lc-auth-body">
          <p className="lc-auth-success-msg">
            Check your inbox! We've sent a verification link to <strong>{registeredEmail}</strong>. Click it to activate your account.
          </p>
        </div>
        <div className="lc-auth-footer">
          <p className="lc-auth-switch">
            <button type="button" className="lc-auth-switch-btn" onClick={() => onSwitchTab('login')}>
              Back to Log In
            </button>
          </p>
        </div>
      </div>
    );
  }

  // Map field-level API errors from { errors: { field: "msg" } }
  const apiFieldErrors = registerError?.data?.errors || {};
  const apiMessage =
    registerError?.status === 409
      ? 'This email is already registered.'
      : !Object.keys(apiFieldErrors).length && registerError?.message
      ? registerError.message
      : null;

  return (
    <form className="lc-auth-form" onSubmit={handleSubmit} noValidate>
      <div className="lc-auth-body">
        <div className="lc-auth-field">
          <label className="lc-auth-label">Full Name</label>
          <input
            type="text"
            name="name"
            className={`lc-auth-input${errors.name || apiFieldErrors.name ? ' lc-auth-input--error' : ''}`}
            placeholder="Alice Tester"
            value={form.name}
            onChange={handleChange}
          />
          {(errors.name || apiFieldErrors.name) && (
            <span className="lc-auth-field-error">{errors.name || apiFieldErrors.name}</span>
          )}
        </div>

        <div className="lc-auth-field">
          <label className="lc-auth-label">Email Address</label>
          <input
            type="email"
            name="email"
            className={`lc-auth-input${errors.email || apiFieldErrors.email ? ' lc-auth-input--error' : ''}`}
            placeholder="alice@example.com"
            value={form.email}
            onChange={handleChange}
          />
          {(errors.email || apiFieldErrors.email) && (
            <span className="lc-auth-field-error">{errors.email || apiFieldErrors.email}</span>
          )}
        </div>

        <div className="lc-auth-field">
          <label className="lc-auth-label">Password</label>
          <input
            type="password"
            name="password"
            className={`lc-auth-input${errors.password || apiFieldErrors.password ? ' lc-auth-input--error' : ''}`}
            placeholder="Min. 8 characters"
            value={form.password}
            onChange={handleChange}
          />
          {(errors.password || apiFieldErrors.password) && (
            <span className="lc-auth-field-error">{errors.password || apiFieldErrors.password}</span>
          )}
        </div>

        {apiMessage && <p className="lc-auth-api-error">{apiMessage}</p>}

        <div className="lc-auth-divider"><span>or</span></div>

        <button
          type="button"
          className="lc-auth-google-btn"
          onClick={() => { window.location.href = `${API_URL}/api/auth/google`; }}
        >
          <GoogleIcon />
          <span className="lc-auth-google-btn-text">Continue with Google</span>
        </button>

        <p className="lc-auth-switch">
          Already have an account?{' '}
          <button type="button" className="lc-auth-switch-btn" onClick={() => onSwitchTab('login')}>
            Log In
          </button>
        </p>
      </div>

      <div className="lc-auth-footer">
        <button type="submit" className="lc-auth-submit" disabled={isPending}>
          {isPending ? 'Creating account…' : 'Create Account'}
        </button>
      </div>
    </form>
  );
};

/* ── Modal shell ─────────────────────────────────────── */
const AuthModal = () => {
  const { isOpen, tab, setTab, close } = useAuthModal();

  // Lock body scroll while open
  useEffect(() => {
    if (isOpen) document.body.style.overflow = 'hidden';
    else        document.body.style.overflow = '';
    return ()  => { document.body.style.overflow = ''; };
  }, [isOpen]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isOpen, close]);

  if (!isOpen) return null;

  return (
    <div className="lc-auth-overlay" onClick={close}>
      <div className="lc-auth-modal" onClick={(e) => e.stopPropagation()}>
        <button className="lc-auth-close" onClick={close} aria-label="Close">✕</button>

        {/* Sticky header — stays visible while the form fields scroll underneath */}
        <div className="lc-auth-header">
          <div className="lc-auth-handle" />

          <h2 className="lc-auth-title">
            {tab === 'login'             ? 'Welcome back'
             : tab === 'forgot-password' ? 'Reset your password'
             :                            'Create your account'}
          </h2>
          <p className="lc-auth-subtitle">
            {tab === 'login'             ? 'Log in to access your pass and rewards.'
             : tab === 'forgot-password' ? "Enter your email and we'll send you a reset link."
             :                            'Join Locals Choice and start exploring.'}
          </p>

          {/* Tab switcher — hidden on forgot-password view */}
          {tab !== 'forgot-password' && (
            <div className="lc-auth-tabs">
              <button
                className={`lc-auth-tab${tab === 'login' ? ' lc-auth-tab--active' : ''}`}
                onClick={() => setTab('login')}
              >
                Log In
              </button>
              <button
                className={`lc-auth-tab${tab === 'register' ? ' lc-auth-tab--active' : ''}`}
                onClick={() => setTab('register')}
              >
                Register
              </button>
            </div>
          )}
        </div>

        {/* Scrollable fields + sticky CTA footer */}
        {tab === 'login'             && <LoginForm    onSwitchTab={setTab} onSuccess={close} />}
        {tab === 'register'          && <RegisterForm onSwitchTab={setTab} />}
        {tab === 'forgot-password'   && <ForgotPasswordForm onSwitchTab={setTab} />}

      </div>
    </div>
  );
};

export default AuthModal;
