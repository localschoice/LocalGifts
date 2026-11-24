/**
 * controllers/admin.passes.controller.js
 *
 * Admin pass management — all routes require requireAdmin middleware.
 *
 * Endpoints:
 *   GET  /api/admin/passes              → listPasses
 *   GET  /api/admin/passes/:id          → getPassDetail
 *   POST /api/admin/passes/:id/resend-email → resendEmail
 */

import { getAdminPasses, getAdminPassById } from '../services/admin.passes.service.js';
import { sendPassConfirmationEmail } from '../lib/email.js';
import supabaseAdmin from '../config/supabaseAdmin.js';

// ─── GET /api/admin/passes ────────────────────────────────────────────────────

/**
 * Returns a paginated list of passes with computed live status.
 *
 * Query params (all optional):
 *   status:    'Active' | 'Expired' | 'Invalid'
 *   pass_type: '3days' | '3weeks' | '3months'
 *   search:    partial match on pass_id
 *   page:      int (default 1)
 *   limit:     int (default 20, max 100)
 */
export async function listPasses(req, res) {
  try {
    const {
      status,
      pass_type,
      search,
      page  = 1,
      limit = 20,
    } = req.query;

    const pageNum  = Math.max(1, parseInt(page, 10)  || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

    const result = await getAdminPasses({
      status,
      pass_type,
      search,
      page:  pageNum,
      limit: limitNum,
    });

    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.passes.controller] listPasses error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/admin/passes/:id ────────────────────────────────────────────────

/**
 * Returns the full detail for a single pass including scan stats.
 * Looks up by internal uuid id.
 */
export async function getPassDetail(req, res) {
  try {
    const { id } = req.params;

    const pass = await getAdminPassById(id);

    if (!pass) {
      return res.status(404).json({ error: 'Pass not found' });
    }

    return res.status(200).json(pass);
  } catch (err) {
    console.error('[admin.passes.controller] getPassDetail error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/admin/passes/:id/resend-email ─────────────────────────────────

/**
 * Resends the pass confirmation email to a specified address.
 * Body: { email: string }  (required)
 *
 * The admin supplies the destination email — this allows resending to a
 * corrected address without modifying the stored customer record.
 */
export async function resendEmail(req, res) {
  try {
    const { id }    = req.params;
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'email is required in the request body' });
    }

    // ── Fetch the pass (need pass_id, secure_token, pass_type, expiration) ──
    const { data: pass, error } = await supabaseAdmin
      .from('passes')
      .select('id, pass_id, secure_token, pass_type, expiration_date, referral_link')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;

    if (!pass) {
      return res.status(404).json({ error: 'Pass not found' });
    }

    console.log(
      `[admin] Resending pass email | pass_id: ${pass.pass_id} | to: ${email} | by admin: ${req.admin?.email ?? 'unknown'}`
    );

    // ── Send — use Gmail transport (GMAIL_APP_PASSWORD already configured) ──
    await sendPassConfirmationEmail({
      to:              email,
      name:            'Locals Choice Member',   // no customer name available via admin
      pass_id:         pass.pass_id,
      secure_token:    pass.secure_token,
      pass_type:       pass.pass_type,
      expiration_date: pass.expiration_date,
      locale:          'en',
    });

    console.log(`[admin] Email resent successfully | pass_id: ${pass.pass_id} | to: ${email}`);

    return res.status(200).json({ message: 'Email resent' });
  } catch (err) {
    console.error('[admin.passes.controller] resendEmail error:', err);
    return res.status(500).json({ error: 'Failed to send email' });
  }
}
