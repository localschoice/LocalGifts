/**
 * Mollie Connect (8 Dec 2026): Gifts paid on the business's own Mollie account (gift_instances.funds_route = 'connect') were already
 * received by the business, so they never count towards a LocalGifts payout. Before migration 267 no Gift is such a Gift.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { fetchAllRowsIn } from '../lib/supabasePaging.js';

const columnMissing = (error) => ['42703', 'PGRST204'].includes(error?.code) || /funds_route/.test(error?.message ?? '');

/** @returns {Promise<Set<string>>} the ids among `instanceIds` that were paid through Mollie Connect */
export async function connectPaidInstanceIds(instanceIds) {
  const ids = [...new Set((instanceIds ?? []).filter(Boolean))];
  if (!ids.length) return new Set();
  try {
    const rows = await fetchAllRowsIn('id', ids, () => supabaseAdmin.from('gift_instances').select('id').eq('funds_route', 'connect'));
    return new Set(rows.map((r) => r.id));
  } catch (error) {
    if (columnMissing(error)) return new Set();
    throw error;
  }
}

/** The Mollie account of a payments row ('legacy' when unknown or before migration 267). No Mollie client is loaded here. */
export async function paymentAccountOf(paymentRowId) {
  if (!paymentRowId) return 'legacy';
  const { data, error } = await supabaseAdmin.from('payments').select('mollie_account').eq('id', paymentRowId).maybeSingle();
  if (error) {
    if (columnMissing(error) || /mollie_account/.test(error.message ?? '')) return 'legacy';
    throw error;
  }
  return data?.mollie_account ?? 'legacy';
}
