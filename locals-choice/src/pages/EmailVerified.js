import React from 'react';
import { useAuthModal } from '../context/AuthContext';
import '../styles/AuthModal.css';

const EmailVerified = ({ onNavigate }) => {
  const { open } = useAuthModal();

  return (
    <main className="lc-reset-page">
      <div className="lc-auth-modal lc-reset-card">
        <div className="lc-auth-logo-wrap">
          <img src="/logo-without-text-white-stripe.png" alt="Locals Choice" className="lc-auth-logo" />
        </div>
        <h2 className="lc-auth-title">Email verified!</h2>
        <p className="lc-auth-subtitle">Your account is now active. You can log in.</p>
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
};

export default EmailVerified;
