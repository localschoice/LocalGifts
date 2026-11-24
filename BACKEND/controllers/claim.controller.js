/**
 * controllers/claim.controller.js
 *
 * Public GET  — location info + deals (no auth required, QR page hydration)
 * Auth'd POST — create a pending claim (requires valid customer_token + active pass)
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import * as ClaimService from '../services/claim.service.js';
import { requireCustomerAuth } from '../middleware/requireCustomerAuth.js';

// Best-effort customer identification for the public GET below — unlike
// requireCustomerAuth, a missing/expired token is not an error here, it just
// means the response isn't enriched with claim_status.
async function getOptionalCustomer(req) {
  try {
    let accessToken = req.cookies?.customer_token;
    if (!accessToken && req.headers.authorization?.startsWith('Bearer ')) {
      accessToken = req.headers.authorization.split(' ')[1];
    }
    if (!accessToken) return null;

    const { data: { user }, error } = await supabaseAdmin.auth.getUser(accessToken);
    if (error || !user) return null;
    return { customerId: user.id };
  } catch {
    return null;
  }
}

// ─── GET /api/claim/location/:scan_token ──────────────────────────────────────

export async function getClaimLocation(req, res) {
  try {
    const { scan_token } = req.params;
    const { deal_id } = req.query;
    const location = await ClaimService.getClaimLocation(scan_token);

    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    if (deal_id) {
      const deal = location.deals.find((d) => d.id === deal_id);
      if (!deal) {
        return res.status(404).json({ error: 'invalid_deal' });
      }
      location.deals = [deal];
    }

    // Optional enrichment: if the request carries a valid customer session
    // with an active pass, attach each deal's claim_status ('pending' |
    // 'accepted' | null) so the frontend can show "Pending"/"Used" and
    // disable re-claiming before the user even taps the button.
    const customer = await getOptionalCustomer(req);
    if (customer) {
      const pass = await ClaimService.getActivePassForCustomer(customer.customerId);
      if (pass) {
        const now = new Date();
        const activeClaims = await ClaimService.getActiveClaimsForPass(pass.id, location.deals.map((d) => d.id));
        location.deals = location.deals.map((d) => {
          const usageLimitType = d.usage_limit_type ?? 'once';
          // 'unlimited' deals never show a used/pending badge — always claimable.
          if (usageLimitType === 'unlimited') return { ...d, claim_status: null };
          const windowKey = ClaimService.getClaimWindowKey(usageLimitType, now);
          const match = activeClaims.find((c) => c.deal_id === d.id && c.claim_window_key === windowKey);
          return { ...d, claim_status: match?.status ?? null };
        });
      }
    }

    return res.json({ location });
  } catch (err) {
    console.error('[claim] getClaimLocation error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/claim ──────────────────────────────────────────────────────────
// Requires requireCustomerAuth middleware (sets req.customer)

export async function createClaim(req, res) {
  try {
    // 1. Authenticated (requireCustomerAuth already ran; re-check defensively)
    if (!req.customer?.customerId) {
      return res.status(401).json({ error: 'unauthenticated', message: 'You must be logged in to claim a benefit.' });
    }
    const { customerId } = req.customer;

    const {
      scan_token,
      deal_id,
    } = req.body;

    if (!scan_token || !deal_id) {
      return res.status(400).json({ error: 'scan_token and deal_id are required' });
    }

    // 2. Active pass required
    const pass = await ClaimService.getActivePassForCustomer(customerId);
    if (!pass) {
      return res.status(403).json({
        error: 'no_active_pass',
        message: 'An active Locals Choice pass is required to claim a benefit.',
      });
    }

    // Resolve location
    const location = await ClaimService.getClaimLocation(scan_token);
    if (!location) {
      return res.status(404).json({ error: 'Location not found for this scan_token' });
    }

    // 3. Location must be active
    if (!location.active) {
      return res.status(403).json({ error: 'location_inactive', message: 'This location is currently unavailable.' });
    }

    // Look up the requested deal directly (regardless of active/date-window state)
    // so we can tell inactive/out-of-window apart from "doesn't exist here".
    const deal = await ClaimService.getDealById(deal_id, location.id);
    if (!deal) {
      return res.status(400).json({ error: 'Deal not found at this location' });
    }

    const now = new Date();

    // 4. Benefit must be active and within its start/end date window
    const withinDateRange =
      (!deal.start_date || new Date(deal.start_date) <= now) &&
      (!deal.end_date   || new Date(deal.end_date)   >= now);

    if (!deal.active || !withinDateRange) {
      return res.status(403).json({ error: 'benefit_inactive', message: 'This benefit is no longer available.' });
    }

    // 5. Benefit must be within its valid_days/valid_time_start/valid_time_end window
    if (!ClaimService.isWithinValidWindow(deal, now)) {
      return res.status(403).json({
        error: 'outside_valid_window',
        message: 'This benefit is not available right now — check its valid days/times.',
      });
    }

    // 6. This pass must not already have a pending/accepted claim for this
    // deal's current usage window (usage_limit_type: 'once' | 'per_day' | 'unlimited')
    const usageLimitType = deal.usage_limit_type ?? 'once';
    const claimWindowKey = ClaimService.getClaimWindowKey(usageLimitType, now);

    if (usageLimitType !== 'unlimited') {
      const alreadyClaimed = await ClaimService.hasActiveClaimForPassAndDeal(pass.id, deal.id, claimWindowKey);
      if (alreadyClaimed) {
        return res.status(409).json({
          error: 'benefit_already_used',
          message: usageLimitType === 'per_day'
            ? "You've already claimed this benefit today. Come back tomorrow!"
            : "You've already claimed this benefit.",
        });
      }
    }

    const dealTitle = deal.title_en ?? deal.title_nl ?? deal.title ?? 'Benefit';

    const claim = await ClaimService.createClaim({
      location_id:   location.id,
      vendor_id:     location.partner_id,
      pass_id:       pass.id,
      pass_public_id: pass.pass_id,
      pass_type:     pass.pass_type,
      customer_id:   customerId,
      customer_name: pass.customer_name ?? null,
      deal_id:       deal.id,
      deal_title:    dealTitle,
      deal_type:     deal.deal_type ?? null,
      location_name: location.name,
      vendor_name:   location.partner_name,
      claim_window_key: claimWindowKey,
    });

    return res.status(201).json({ claim });
  } catch (err) {
    if (err.code === 'benefit_already_used') {
      return res.status(409).json({
        error: 'benefit_already_used',
        message: "You've already claimed this benefit.",
      });
    }
    console.error('[claim] createClaim error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
