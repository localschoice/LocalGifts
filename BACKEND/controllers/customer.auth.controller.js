import {
  registerCustomer,
  loginCustomer,
  sendPasswordReset,
  updatePassword,
  updatePasswordWithTokenHash,
  claimGuestPasses,
  handleGoogleSession,
  completeGoogleSignUp,
  getGoogleTermsStatus,
  resendVerificationEmail,
} from '../services/customer.auth.service.js';
import { claimGuestGiftPurchases } from '../services/lg.customer.service.js';
import { claimGuestReceivedGifts } from '../services/lg.reveal.service.js';
import { checkLogin, recordLoginFailure, recordLoginSuccess, sendLocked } from '../services/loginThrottle.service.js';

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

function setAuthCookies(res, req, session) {
  const isHttps = req.secure || req.headers['x-forwarded-proto']?.split(',')[0].trim() === 'https';
  const cookieOpts = {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
  };
  res.cookie('customer_token', session.access_token, {
    ...cookieOpts,
    maxAge: session.expires_in * 1000,
  });
  res.cookie('customer_refresh_token', session.refresh_token, {
    ...cookieOpts,
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

function clearAuthCookies(res, req) {
  const isHttps = req.secure || req.headers['x-forwarded-proto']?.split(',')[0].trim() === 'https';
  const cookieOpts = {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
  };
  res.clearCookie('customer_token', cookieOpts);
  res.clearCookie('customer_refresh_token', cookieOpts);
}

export async function register(req, res) {
  try {
    const { name, email, password, locale = 'en', termsAccepted } = req.body;

    const errors = {};
    if (!name || typeof name !== 'string') errors.name = 'Name is required';
    if (!email || typeof email !== 'string' || !isValidEmail(email)) errors.email = 'Valid email is required';
    if (!password || typeof password !== 'string' || password.length < 8) errors.password = 'Password must be at least 8 characters';
    // Pre-launch QA fix (point 49) — enforced server-side, not just via the
    // frontend checkbox being required: a direct API call must not be able
    // to skip consent just by omitting the field the UI happens to send.
    if (termsAccepted !== true) errors.termsAccepted = 'You must agree to the Terms and Privacy Policy';

    if (Object.keys(errors).length) {
      return res.status(400).json({ status: 'error', errors });
    }

    const sanitizedName = name.trim();
    const sanitizedEmail = email.trim().toLowerCase();
    // Client doc "LG - Review" point 4 — whitelisted, not just trimmed:
    // `profiles.locale` has no DB-level CHECK constraint, so an
    // unvalidated value here would silently break every i18n lookup that
    // expects exactly 'nl'/'en' (LocalizationProvider.jsx, email dictionaries).
    const sanitizedLocale = locale === 'nl' ? 'nl' : 'en';

    const newUser = await registerCustomer({
      email: sanitizedEmail,
      password,
      name: sanitizedName,
      locale: sanitizedLocale,
      // Server-stamped, not client-supplied — the client only sends
      // WHETHER it was accepted (validated above); the "when" is the
      // moment this request was actually processed, not whatever a client
      // could claim.
      termsAcceptedAt: new Date().toISOString(),
    }, req.headers.origin);

    claimGuestPasses(newUser.id, sanitizedEmail);
    claimGuestGiftPurchases(newUser.id, sanitizedEmail); // TASK 20, AUTH-01 — same trigger point as claimGuestPasses, fire-and-forget
    claimGuestReceivedGifts(newUser.id, sanitizedEmail); // pre-launch QA point 21 — recipient-side equivalent, same trigger point

    return res.status(201).json(newUser);
  } catch (err) {
    console.error('[customer.auth.controller] register error:', err);
    if (err.code === 'unconfirmed_resent') {
      return res.status(200).json({
        status: 'success',
        code: 'unconfirmed_resent',
        message: 'This email is already registered but not yet verified. We\'ve sent a new verification link — please check your inbox.',
      });
    }
    // Direct user bug fix — `email_already_confirmed` is the new, real
    // signal (services/customer.auth.service.js:registerCustomer checks
    // email_confirmed_at directly now) that this is genuinely a taken,
    // verified email. The string-matching checks below stay only as the
    // defense-in-depth fallback that function's own doc comment describes
    // (a narrow concurrent-signup race) — not the primary path anymore.
    if (
      err.code === 'email_already_confirmed' ||
      err.message?.toLowerCase().includes('already been registered') ||
      err.message?.toLowerCase().includes('already registered') ||
      err.code === '23505'
    ) {
      return res.status(409).json({ status: 'error', message: 'Email already registered' });
    }
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

export async function resendVerification(req, res) {
  try {
    const { email } = req.body;

    if (!email || typeof email !== 'string' || !isValidEmail(email)) {
      return res.status(400).json({ status: 'error', message: 'Valid email is required' });
    }

    const sanitizedEmail = email.trim().toLowerCase();

    try {
      await resendVerificationEmail(sanitizedEmail, req.headers.origin);
    } catch (err) {
      console.error('[customer.auth.controller] resendVerification send error:', err.message);
    }

    // Always return a generic success message — do not reveal whether the
    // email exists or is already confirmed.
    return res.status(200).json({
      status: 'success',
      message: 'If that email is registered and not yet verified, a new verification link has been sent.',
    });
  } catch (err) {
    console.error('[customer.auth.controller] resendVerification error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

export async function login(req, res) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ status: 'error', message: 'Email and password are required' });
    }

    const sanitizedEmail = email.trim().toLowerCase();
    // Brute-force brake (services/loginThrottle.service.js). Supabase has its own limits, but every login reaches it from this
    // server's address, so Supabase cannot tell one attacker apart from all other customers.
    const lock = await checkLogin('customer', sanitizedEmail, req.ip);
    if (lock.locked) {
      return sendLocked(res, lock.retryAfterSeconds, { status: 'error', code: 'rate_limited', message: 'Too many attempts. Please try again later.', retry_after: lock.retryAfterSeconds });
    }
    let session;
    try {
      session = await loginCustomer({ email: sanitizedEmail, password });
    } catch (err) {
      if (err.message?.toLowerCase().includes('invalid login credentials')) await recordLoginFailure('customer', sanitizedEmail, req.ip);
      throw err;
    }
    await recordLoginSuccess('customer', sanitizedEmail);

    setAuthCookies(res, req, session);

    // TASK 20, AUTH-01 — decided to ALSO fire on plain login, not just
    // registration/first Google sign-in (see lg.customer.service.js's own
    // doc comment for the full reasoning): closes a real gap where an
    // account already existed BEFORE a later guest purchase under its
    // email — registration/first-Google-signin never revisit that account,
    // so without this the purchase would never get claimed. Kept cheap via
    // 131_gift_instances_buyer_email_index.sql's partial index (unclaimed
    // rows only) — a login with nothing to claim resolves via that index,
    // not a table scan. Deliberately NOT retrofitted onto claimGuestPasses/
    // the LC passes login flow — that's shared, unrelated LC code this task
    // has no reason to touch; logged as a known, deliberate inconsistency
    // in docs/KNOWN_ISSUES.md rather than silently left unmentioned.
    if (session?.user?.id) {
      claimGuestGiftPurchases(session.user.id, sanitizedEmail);
      claimGuestReceivedGifts(session.user.id, sanitizedEmail);
    }

    return res.status(200).json({
      status: 'success',
      message: 'Logged in successfully',
      access_token: session.access_token,
      expires_in: session.expires_in,
    });
  } catch (err) {
    console.error('[customer.auth.controller] login error:', err);
    if (err.message?.toLowerCase().includes('invalid login credentials')) {
      return res.status(401).json({ status: 'error', message: 'Invalid credentials' });
    }
    if (err.message?.toLowerCase().includes('email not confirmed') || err.code === 'email_not_confirmed') {
      return res.status(403).json({ status: 'error', code: 'email_not_confirmed', message: 'Please verify your email before logging in. Check your inbox for the verification link.' });
    }
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

export function logout(req, res) {
  clearAuthCookies(res, req);
  return res.status(200).json({ status: 'success', message: 'Logged out successfully' });
}

export async function forgotPassword(req, res) {
  try {
    const { email } = req.body;

    if (!email || typeof email !== 'string' || !isValidEmail(email)) {
      return res.status(400).json({ status: 'error', message: 'Valid email is required' });
    }

    const sanitizedEmail = email.trim().toLowerCase();

    // Fire and ignore errors — always return 200 to prevent email enumeration
    try {
      await sendPasswordReset(sanitizedEmail, req.headers.origin);
    } catch (err) {
      console.error('[customer.auth.controller] forgotPassword send error:', err.message);
    }

    return res.status(200).json({
      status: 'success',
      message: 'If that email is registered, a reset link has been sent.',
    });
  } catch (err) {
    console.error('[customer.auth.controller] forgotPassword error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

// Google sign-in is shared by LC and LG (same Supabase project, same Supabase redirect URL). The app that
// started it is remembered in a short-lived cookie on this backend's own domain, so the redirect hop can send
// the person back to THAT app, with no extra URL needed in Supabase's allow-list. LC keeps its old behaviour.
const OAUTH_APP_COOKIE = 'oauth_app';

/** GET /api/auth/google/status - must this Google account still accept the Terms? */
export async function googleStatus(req, res) {
  try {
    return res.status(200).json(await getGoogleTermsStatus(req.customer.customerId));
  } catch (err) {
    console.error('[google] googleStatus error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Could not check your account' });
  }
}

/** POST /api/auth/google/complete - the "Almost there" step of a Google sign-up (language + Terms). */
export async function googleComplete(req, res) {
  try {
    const result = await completeGoogleSignUp(req.customer.customerId, req.body ?? {});
    return res.status(200).json({ status: 'success', ...result });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ status: 'error', message: err.message });
    console.error('[google] googleComplete error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Could not finish your sign-up' });
  }
}

export function googleRedirect(req, res) {
  const isHttps = req.secure || req.headers['x-forwarded-proto']?.split(',')[0].trim() === 'https';
  if (req.query.app === 'lg') {
    res.cookie(OAUTH_APP_COOKIE, 'lg', { httpOnly: true, secure: isHttps, sameSite: 'lax', maxAge: 10 * 60 * 1000 });
  } else {
    res.clearCookie(OAUTH_APP_COOKIE);
  }
  const supabaseUrl = process.env.SUPABASE_URL;
  const redirectTo  = encodeURIComponent(`${backendUrl()}/api/auth/redirect?next=callback`);
  const url = `${supabaseUrl}/auth/v1/authorize?provider=google&redirect_to=${redirectTo}`;
  console.log('[google] Redirecting to Supabase OAuth URL');
  return res.redirect(url);
}

function backendUrl() {
  return process.env.APP_URL || 'http://localhost:3001';
}

// ⚠️ 2026-09-07: signup verification and password reset NO LONGER go through
// this endpoint (see customer.auth.service.js:sendVerificationEmail/
// sendPasswordReset's own doc comments) — both switched to a `hashed_token` +
// client-side `verifyOtp()` flow that never asks Supabase to redirect
// anywhere, after this endpoint itself turned out to hit the exact same
// Redirect-URL-allow-list wall it was built to route around (routing through
// our own backend still means Supabase has to be told to trust SOME URL).
// Only Google OAuth genuinely still needs a real browser redirect back from
// Supabase (`signInWithOAuth`/`/authorize` has no OTP-style alternative), so
// this endpoint stays, narrowed to that one real remaining case.
//
// Fragment note (still relevant for OAuth): Supabase's implicit-flow links
// append the session as a URL hash fragment (#access_token=...), which
// browsers never send to a server — so this handler can't read or act on it.
// It doesn't need to: when a 302 Location header has no fragment of its own,
// browsers re-attach the original request's fragment to the new location, so
// it survives this hop straight through to the frontend untouched (verified
// live via Playwright).
const REDIRECT_TARGETS = {
  callback: (req) => (req.cookies?.[OAUTH_APP_COOKIE] === 'lg'
    ? `${process.env.LG_FRONTEND_URL || process.env.FRONTEND_URL || 'http://localhost:3000'}/auth/callback`
    : `${process.env.FRONTEND_URL || 'http://localhost:3000'}/auth/callback`),
};

/**
 * GET /api/auth/redirect?next=<key>
 * Public, no auth. Used only by the Google OAuth handoff now — see
 * REDIRECT_TARGETS' own doc comment above.
 */
export function redirectToApp(req, res) {
  const target = REDIRECT_TARGETS[req.query.next];
  const url = target ? target(req) : `${process.env.FRONTEND_URL || 'http://localhost:3000'}/sign-in`;
  res.clearCookie(OAUTH_APP_COOKIE);
  return res.redirect(url);
}

export async function googleSession(req, res) {
  try {
    const { access_token, refresh_token, locale } = req.body;

    if (!access_token) {
      return res.status(400).json({ status: 'error', message: 'access_token is required' });
    }

    console.log('[google] Received session handoff from frontend');
    const session = await handleGoogleSession(access_token, refresh_token, { locale });
    setAuthCookies(res, req, session);
    console.log('[google] Cookies set — Google login complete');

    // `needs_terms`: a new Google account (or one that never accepted the Terms) is asked to accept them
    // and confirm its language once, on the "Almost there" screen, before it goes any further.
    return res.status(200).json({ status: 'success', access_token: session.access_token, is_new: session.isNew, needs_terms: session.needsTerms });
  } catch (err) {
    console.error('[google] googleSession error:', err.message);
    return res.status(401).json({ status: 'error', message: 'Invalid or expired Google token' });
  }
}

export async function resetPassword(req, res) {
  try {
    const { access_token, token_hash, password } = req.body;

    if ((!access_token || typeof access_token !== 'string') && (!token_hash || typeof token_hash !== 'string')) {
      return res.status(400).json({ status: 'error', message: 'Access token or reset token is required' });
    }
    if (!password || typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ status: 'error', message: 'Password must be at least 8 characters' });
    }

    if (token_hash) {
      await updatePasswordWithTokenHash(token_hash, password);
    } else {
      await updatePassword(access_token, password);
    }

    return res.status(200).json({ status: 'success', message: 'Password has been reset successfully' });
  } catch (err) {
    console.error('[customer.auth.controller] resetPassword error:', err);
    if (err.code === 'account_disabled') {
      return res.status(403).json({ status: 'error', code: 'account_disabled', message: 'This account has been disabled and its password cannot be reset' });
    }
    if (err.message?.includes('Invalid or expired token')) {
      return res.status(400).json({ status: 'error', message: 'Reset token is invalid or has expired' });
    }
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}
