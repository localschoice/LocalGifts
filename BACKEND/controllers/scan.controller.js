/**
 * controllers/scan.controller.js
 *
 * Handles requests for the vendor QR-scan page (/scan/:scan_token).
 *
 * Routes:
 *   GET  /api/scan/location/:scan_token  → getScanLocation
 *   POST /api/scan/use-benefit           → useBenefit
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { getScanLocationByToken, getLocationByScanToken } from '../services/validate.service.js';

// ─── GET /api/scan/location/:scan_token ──────────────────────────────────────

/**
 * Returns venue name, city, and active deals for the scan page.
 * Returns 404 if the token is unknown.
 */
export async function getScanLocation(req, res) {
  const { scan_token } = req.params;

  const location = await getScanLocationByToken(scan_token);
  if (!location) {
    return res.status(404).json({ error: 'Invalid scan link' });
  }

  // Fetch active, in-window deals for this location
  const now = new Date().toISOString();
  const { data: deals, error: dealsErr } = await supabaseAdmin
    .from('deals')
    .select('id, title_en, title_nl, title, deal_type, benefit, benefit_type, benefit_value, checkpoints, position, sort_order, visibility, action_type')
    .eq('location_id', location.id)
    .eq('active', true)
    .eq('action_type', 'scan')
    .or(`start_date.is.null,start_date.lte.${now}`)
    .or(`end_date.is.null,end_date.gte.${now}`)
    .order('sort_order', { ascending: true })
    .order('position', { ascending: true });

  if (dealsErr) {
    console.error('[scan.controller] deals fetch error:', dealsErr.message);
  }

  return res.status(200).json({
    id:    location.id,
    name:  location.name,
    city:  location.city,
    deals: (deals ?? []).map((d) => ({
      id:            d.id,
      title:         d.title_en ?? d.title_nl ?? d.title ?? 'Benefit',
      deal_type:     d.deal_type,
      benefit:       d.benefit,
      benefit_type:  d.benefit_type,
      benefit_value: d.benefit_value,
      checkpoints:   d.checkpoints,
      visibility:    d.visibility ?? 'public',
    })),
  });
}

// ─── POST /api/scan/use-benefit ───────────────────────────────────────────────

/**
 * Records that a vendor selected a Choice Benefit after a valid pass scan.
 *
 * Body:
 *   scan_token   {string}  — identifies the location + vendor
 *   deal_id      {string}  — deals.id of the selected benefit
 *   pass_id      {string}  — the 12-char public pass_id from the QR scan
 *   scan_log_id  {string?} — optional scan_logs.id to link back to the scan
 *
 * Returns: { id, used_at }
 */
export async function useBenefit(req, res) {
  const { scan_token, deal_id, pass_id, scan_log_id } = req.body;

  if (!scan_token || !deal_id || !pass_id) {
    return res.status(400).json({ error: 'scan_token, deal_id and pass_id are required' });
  }

  // Resolve location + vendor from scan_token
  const locationRow = await getLocationByScanToken(scan_token);
  if (!locationRow) {
    return res.status(404).json({ error: 'Invalid scan link' });
  }

  const { id: location_id, partner_id: vendor_id } = locationRow;

  // Fetch deal — must belong to this location
  const { data: deal, error: dealErr } = await supabaseAdmin
    .from('deals')
    .select('id, title_en, title_nl, title, deal_type, location_id')
    .eq('id', deal_id)
    .maybeSingle();

  if (dealErr || !deal) {
    return res.status(404).json({ error: 'Deal not found' });
  }

  if (deal.location_id !== location_id) {
    return res.status(403).json({ error: 'Deal does not belong to this location' });
  }

  // Fetch pass for denormalized fields
  const { data: pass, error: passErr } = await supabaseAdmin
    .from('passes')
    .select('id, pass_id, pass_type, customer_name, customer_id')
    .eq('pass_id', pass_id)
    .maybeSingle();

  if (passErr || !pass) {
    return res.status(404).json({ error: 'Pass not found' });
  }

  const deal_title = deal.title_en ?? deal.title_nl ?? deal.title ?? 'Benefit';

  // Parse device from UA (same logic as validate.controller)
  const ua = req.headers['user-agent'] ?? '';
  let os = 'Desktop';
  if (/iPhone/i.test(ua))       os = 'iPhone';
  else if (/iPad/i.test(ua))    os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  let browser = 'Browser';
  if (/Edg\//i.test(ua))          browser = 'Edge';
  else if (/OPR\//i.test(ua))     browser = 'Opera';
  else if (/Chrome\//i.test(ua))  browser = 'Chrome';
  else if (/Safari\//i.test(ua))  browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  const device = ua ? `${os} / ${browser}` : null;

  const { data: usage, error: insertErr } = await supabaseAdmin
    .from('deal_usages')
    .insert({
      deal_id,
      scan_log_id:    scan_log_id ?? null,
      location_id,
      vendor_id:      vendor_id   ?? null,
      pass_id:        pass.id,
      deal_title,
      deal_type:      deal.deal_type      ?? null,
      pass_public_id: pass.pass_id        ?? null,
      pass_type:      pass.pass_type      ?? null,
      customer_name:  pass.customer_name  ?? null,
      customer_id:    pass.customer_id    ?? null,
      device,
    })
    .select('id, used_at')
    .single();

  if (insertErr) {
    console.error('[scan.controller] useBenefit insert error:', insertErr.message);
    return res.status(500).json({ error: 'Failed to record benefit usage' });
  }

  return res.status(201).json({ id: usage.id, used_at: usage.used_at });
}
