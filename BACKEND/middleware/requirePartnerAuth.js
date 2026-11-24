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

/**
 * Same Supabase Auth session as requireCustomerAuth, plus a check that this
 * profile holds the 'partner' role and is linked to a business — either as
 * the Owner (partners.profile_id) or as an active Team & Access member
 * (partner_members). Sets req.partner = { profileId, partnerId, email,
 * role, permissions }. `role` is 'owner' | 'manager' | 'staff'; `permissions`
 * is 'all' for the Owner or the member's permission_templates array
 * otherwise — neither is enforced by any route yet, they're carried for a
 * future gating pass.
 */
export const requirePartnerAuth = async (req, res, next) => {
  try {
    let accessToken = req.cookies?.customer_token;
    const refreshToken = req.cookies?.customer_refresh_token;

    if (!accessToken && req.headers.authorization?.startsWith('Bearer ')) {
      accessToken = req.headers.authorization.split(' ')[1];
    }

    let user = null;

    if (accessToken) {
      const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
      if (!error && data.user) user = data.user;
    }

    if (!user && refreshToken) {
      try {
        const session = await refreshCustomerSession(refreshToken);
        setAuthCookies(res, req, session);
        user = session.user;
      } catch {
        // Refresh also failed — fall through to 401
      }
    }

    if (!user) {
      return res.status(401).json({ status: 'error', error: 'unauthenticated', message: 'Unauthorized: Missing or expired token' });
    }

    const [{ data: roleRow }, { data: partner }, { data: member }] = await Promise.all([
      supabaseAdmin.from('profile_roles').select('role').eq('profile_id', user.id).eq('role', 'partner').maybeSingle(),
      supabaseAdmin.from('partners').select('id').eq('profile_id', user.id).maybeSingle(),
      supabaseAdmin
        .from('partner_members')
        .select('id, partner_id, base_role, permission_templates, refund_permission')
        .eq('profile_id', user.id)
        .eq('status', 'active')
        .maybeSingle(),
    ]);

    if (!roleRow || (!partner && !member)) {
      return res.status(403).json({ status: 'error', error: 'forbidden', message: 'Forbidden: not a business account' });
    }

    // refundPermission (Phase 3, TASK 7): per spec §5's BusinessUser data
    // contract, a field on the user record, not a permission_templates
    // entry. The Owner is always effectively true here — Owners aren't
    // rows in partner_members at all, and the role table gives them
    // unconditional refund access; no flag is stored or needed for them.
    req.partner = partner
      ? { profileId: user.id, partnerId: partner.id, email: user.email, role: 'owner', permissions: 'all', refundPermission: true }
      : { profileId: user.id, partnerId: member.partner_id, email: user.email, role: member.base_role, permissions: member.permission_templates, refundPermission: !!member.refund_permission };
    return next();
  } catch (error) {
    console.error('[requirePartnerAuth] Unexpected error:', error.message);
    return res.status(401).json({ status: 'error', error: 'unauthenticated', message: 'Unauthorized: Invalid token' });
  }
};
