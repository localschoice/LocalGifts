import { useEffect } from 'react';
import '../styles/AuthModal.css';
import { setAccessToken } from '../lib/api';

const API_URL = process.env.REACT_APP_API_URL ?? 'http://localhost:3001';

const AuthCallback = () => {
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.substring(1));
    const access_token  = params.get('access_token');
    const refresh_token = params.get('refresh_token');

    if (!access_token) {
      window.location.replace('/login?error=oauth_failed');
      return;
    }

    fetch(`${API_URL}/api/auth/google/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ access_token, refresh_token }),
    })
      .then(r => r.json())
      .then(d => {
        if (d?.access_token) setAccessToken(d.access_token);
        window.location.replace(d.status === 'success' ? '/pass' : '/login?error=oauth_failed');
      })
      .catch(() => window.location.replace('/login?error=oauth_failed'));
  }, []);

  return (
    <main className="lc-reset-page">
      <div className="lc-auth-modal lc-reset-card" style={{ textAlign: 'center' }}>
        <div className="lc-auth-logo-wrap" style={{ display: 'flex', justifyContent: 'center' }}>
          <div className="lc-auth-logo">
            <img src="/logo-without-text-white-stripe.png" alt="Locals Choice" />
          </div>
        </div>
        <p className="lc-auth-subtitle" style={{ marginTop: '16px' }}>Signing you in…</p>
      </div>
    </main>
  );
};

export default AuthCallback;
