import { acceptPartnerInvite, registerBusiness } from '../services/business.auth.service.js';
import { sanitizeTrackingInput, sendCompleteRegistrationEvent } from '../services/metaCapi.service.js';
import { acceptTeamInvite } from '../services/business.team.service.js';

// A single invite link format is emailed for both an Owner invite
// (partner_invites, admin-issued) and a team-member invite
// (partner_member_invites, Owner-issued from Team & Access) — try the
// owner table first, and only fall through to the team table when the
// token genuinely isn't an owner-invite token, so any other error (e.g.
// EMAIL_ALREADY_LINKED) surfaces immediately instead of being masked.
export async function acceptInvite(req, res) {
  try {
    const { token, password } = req.body || {};

    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'token is required' });
    }
    if (!password || typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'password must be at least 8 characters' });
    }

    try {
      await acceptPartnerInvite({ token, password });
    } catch (err) {
      if (err.code !== 'INVALID_OR_EXPIRED') throw err;
      await acceptTeamInvite({ token, password });
    }

    return res.status(200).json({ message: 'Password set. You can now log in.' });
  } catch (err) {
    if (err.code === 'INVALID_OR_EXPIRED') {
      return res.status(410).json({ error: 'This invite link is invalid or has expired' });
    }
    if (err.code === 'EMAIL_ALREADY_LINKED') {
      return res.status(409).json({ error: err.message });
    }
    console.error('[business.auth.controller] acceptInvite error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/**
 * TASK 35 — POST /api/business/register, no requirePartnerAuth (the one
 * legitimate unauthenticated entry point into partner-space). `category`
 * used to be validated against a small hardcoded list — direct user
 * correction (2026-09-07): read the real, admin-managed category list
 * instead (`GET /api/categories`, `services/categories.service.js`, the
 * SAME `main_categories` table Admin → Categories manages and the rest of
 * the platform's own filter pickers already read — API_DOCS.md §33).
 * `locations.category` itself stays the plain free-text column it always
 * was (no DB-level CHECK constraint, confirmed against migration 003) —
 * this only changes where the list of ACCEPTABLE values at signup comes
 * from, not the column being written to.
 */
export async function register(req, res) {
  try {
    const { ownerName, email, password, businessName, address, phone, lat, lng, termsAccepted, locale } = req.body || {};

    const errors = {};
    if (!ownerName || typeof ownerName !== 'string' || !ownerName.trim()) errors.ownerName = 'Owner name is required';
    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'A valid email is required';
    if (!password || typeof password !== 'string' || password.length < 8) errors.password = 'Password must be at least 8 characters';
    if (!businessName || typeof businessName !== 'string' || !businessName.trim()) errors.businessName = 'Business name is required';
    // Pre-launch QA fix (point 49) — same server-side enforcement as
    // customer.auth.controller.js:register.
    if (termsAccepted !== true) errors.termsAccepted = 'You must agree to the Terms and Privacy Policy';

    // Client message (LG_20 section 2): the business must not select its own category. Rejected, not ignored.
    if (req.body?.category !== undefined) errors.category = 'The category is chosen by LocalGifts during review.';

    if (Object.keys(errors).length) {
      return res.status(400).json({ status: 'error', errors });
    }

    const result = await registerBusiness({
      ownerName: ownerName.trim(),
      email,
      password,
      businessName: businessName.trim(),
      address: typeof address === 'string' ? address.trim() : null,
      phone: typeof phone === 'string' ? phone.trim() : null,
      lat: typeof lat === 'number' ? lat : Number(lat) || undefined,
      lng: typeof lng === 'number' ? lng : Number(lng) || undefined,
      // Google address autocomplete: the business picked its own Google listing (drives the Store Page Google rating).
      googlePlaceId: typeof req.body?.googlePlaceId === 'string' && /^[A-Za-z0-9_-]{10,300}$/.test(req.body.googlePlaceId) ? req.body.googlePlaceId : undefined,
      termsAcceptedAt: new Date().toISOString(),
      // Client doc "LG - Review" point 4 — main language chosen at sign-up.
      // Validated loosely here (defaults to 'en' for anything else) since
      // registerBusiness's own `resolvedLocale` guard is the real
      // enforcement point; a request from an older, not-yet-updated client
      // simply gets the same 'en' default this always had.
      locale: locale === 'nl' ? 'nl' : 'en',
    });

    // Tracking option B: Meta CompleteRegistration, only with marketing consent sent by the sign-up form and the META_* env vars.
    // Never throws; bounded by its own timeout.
    await sendCompleteRegistrationEvent({ partnerId: result?.partnerId, email: result?.email ?? email, tracking: sanitizeTrackingInput(req.body?.tracking, req) });

    return res.status(201).json(result);
  } catch (err) {
    if (err.code === 'EMAIL_ALREADY_LINKED') {
      return res.status(409).json({ status: 'error', error: err.message });
    }
    // Direct user bug fix — same real distinction customer.auth.controller.js
    // makes: an unverified re-registration attempt now resends a fresh
    // verification link (business.auth.service.js:registerBusiness checks
    // email_confirmed_at directly) rather than falling into the generic
    // "already registered" branch below, which used to catch this case too
    // (this error's own message text also contains "already registered").
    if (err.code === 'unconfirmed_resent') {
      return res.status(200).json({
        status: 'success',
        code: 'unconfirmed_resent',
        message: 'This email is already registered but not yet verified. We\'ve sent a new verification link — please check your inbox.',
      });
    }
    if (err.message?.toLowerCase().includes('already been registered') || err.message?.toLowerCase().includes('already registered')) {
      return res.status(409).json({ status: 'error', error: 'That email is already registered.' });
    }
    console.error('[business.auth.controller] register error:', err);
    return res.status(500).json({ status: 'error', error: 'Internal server error' });
  }
}
