import { Router } from 'express';
import supabaseAdmin from '../config/supabaseAdmin.js';

const router = Router();

/**
 * GET /api/partner/:code
 *
 * Public endpoint — no auth required.
 * Used by the partner landing page to personalise the page and pass
 * partner_code into the checkout form.
 */
router.get('/:code', async (req, res) => {
  try {
    const { code } = req.params;

    const { data: partner, error } = await supabaseAdmin
      .from('partners')
      .select('name, referral_code')
      .eq('referral_code', code)
      .eq('active', true)
      .maybeSingle();

    if (error) throw error;

    if (!partner) {
      return res.status(404).json({ error: 'Partner not found' });
    }

    return res.status(200).json({
      name:          partner.name,
      referral_code: partner.referral_code,
      referral_link: `${process.env.APP_URL}/ref/partner/${partner.referral_code}`,
    });
  } catch (err) {
    console.error('[partner] lookup error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
