import supabaseAdmin from '../config/supabaseAdmin.js';
import { refreshCustomerSession } from '../services/customer.auth.service.js';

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

export const requireCustomerAuth = async (req, res, next) => {
  try {
    let accessToken = req.cookies?.customer_token;
    const refreshToken = req.cookies?.customer_refresh_token;

    if (!accessToken && req.headers.authorization?.startsWith('Bearer ')) {
      accessToken = req.headers.authorization.split(' ')[1];
    }

    // Try the access token first
    if (accessToken) {
      const { data: { user }, error } = await supabaseAdmin.auth.getUser(accessToken);
      if (!error && user) {
        req.customer = { customerId: user.id, email: user.email };
        return next();
      }
    }

    // Access token missing or expired — try to refresh
    if (refreshToken) {
      try {
        const session = await refreshCustomerSession(refreshToken);
        setAuthCookies(res, req, session);
        req.customer = { customerId: session.user.id, email: session.user.email };
        return next();
      } catch {
        // Refresh also failed — fall through to 401
      }
    }

    return res.status(401).json({ status: 'error', error: 'unauthenticated', message: 'Unauthorized: Missing or expired token' });
  } catch (error) {
    console.error('[Auth Middleware] Unexpected error:', error.message);
    return res.status(401).json({ status: 'error', error: 'unauthenticated', message: 'Unauthorized: Invalid token' });
  }
};

/**
 * Review #21 - resolves the signed-in customer for a PUBLIC route without
 * ever failing it: no/invalid/expired token simply means "anonymous" (null).
 * Used where a public link (e.g. the gift reveal link) must behave
 * differently when the viewer is a known account - never to grant access.
 *
 * @returns {Promise<{id: string, email: string|null}|null>}
 */
export async function getOptionalCustomer(req) {
  try {
    let accessToken = req.cookies?.customer_token;
    if (!accessToken && req.headers.authorization?.startsWith('Bearer ')) {
      accessToken = req.headers.authorization.split(' ')[1];
    }
    if (!accessToken) return null;
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(accessToken);
    if (error || !user) return null;
    return { id: user.id, email: user.email ?? null };
  } catch {
    return null;
  }
}
