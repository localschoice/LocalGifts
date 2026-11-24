import supabaseAdmin from '../config/supabaseAdmin.js';
import { refreshCustomerSession } from '../services/customer.auth.service.js';

/**
 * Like requireCustomerAuth, but never blocks the request — sets req.customer
 * when a valid session is present, otherwise leaves it undefined and moves
 * on. Used by public endpoints (Home/Discover) that personalize for logged-in
 * customers but must keep working for anonymous visitors.
 */
export const optionalCustomerAuth = async (req, res, next) => {
  try {
    let accessToken = req.cookies?.customer_token;
    const refreshToken = req.cookies?.customer_refresh_token;

    if (!accessToken && req.headers.authorization?.startsWith('Bearer ')) {
      accessToken = req.headers.authorization.split(' ')[1];
    }

    if (accessToken) {
      const { data: { user }, error } = await supabaseAdmin.auth.getUser(accessToken);
      if (!error && user) {
        req.customer = { customerId: user.id, email: user.email };
        return next();
      }
    }

    if (refreshToken) {
      try {
        const session = await refreshCustomerSession(refreshToken);
        req.customer = { customerId: session.user.id, email: session.user.email };
        return next();
      } catch {
        // Refresh failed — proceed as anonymous.
      }
    }
  } catch (error) {
    console.error('[optionalCustomerAuth] Unexpected error (proceeding anonymous):', error.message);
  }

  return next();
};
