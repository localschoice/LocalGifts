/**
 * services/admin.lgCard.service.js
 *
 * Review-doc item 6 ("LG Card") — admin surface: denomination/price
 * management (direct user decision: LocalGifts, not a merchant, issues
 * this card, and the sale price is admin-editable, independent of face
 * value) and the card ledger view ("Admin must see original value,
 * current balance, total redeemed, outstanding balance and full
 * redemption history" — the doc's own exact wording). Mirrors
 * admin.lg.service.js's listInstances/getInstanceById shape.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { getLgCardLedger } from './lg.card.service.js';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

// ─── Denominations ───────────────────────────────────────────────────────────

export async function listDenominations() {
  const { data, error } = await supabaseAdmin
    .from('lg_card_denominations')
    .select('*')
    .order('value_cents', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function updateDenomination(valueCents, { priceCents, active }, adminProfileId) {
  const patch = { updated_by: adminProfileId };
  if (priceCents !== undefined) {
    if (!Number.isInteger(priceCents) || priceCents <= 0) {
      throw serviceError('invalid_price', 'price_cents must be a positive integer', 400);
    }
    patch.price_cents = priceCents;
  }
  if (active !== undefined) patch.active = !!active;

  const { data, error } = await supabaseAdmin
    .from('lg_card_denominations')
    .update(patch)
    .eq('value_cents', valueCents)
    .select('*')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw serviceError('not_found', 'Denomination not found', 404);
  return data;
}

// ─── Cards (list + ledger detail) ───────────────────────────────────────────

const CARD_LIST_FIELDS = 'id, gift_id_public, status, is_gift, value_cents, balance_cents, price_paid_cents, buyer_email, buyer_name, recipient_email, recipient_name, created_at, delivered_at';

export async function listCards({ status, is_gift, search, page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = supabaseAdmin
    .from('lg_cards')
    .select(CARD_LIST_FIELDS, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (status) query = query.eq('status', status);
  if (is_gift !== undefined) query = query.eq('is_gift', is_gift);
  if (search) query = query.or(`buyer_email.ilike.%${search}%,recipient_email.ilike.%${search}%,gift_id_public.ilike.%${search}%`);

  const { data, error, count } = await query;
  if (error) throw error;
  return { cards: data ?? [], page, limit, total: count ?? 0 };
}

/**
 * The real ledger view — reuses lg.card.service.js:getLgCardLedger (the
 * SAME function the customer-facing reveal endpoint uses — one source of
 * truth for "original value, current balance, total redeemed, outstanding
 * balance and full redemption history", not a second computation that
 * could drift between what admin sees and what the customer sees).
 */
export async function getCardDetail(id) {
  return getLgCardLedger(id);
}
