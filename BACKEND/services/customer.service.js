import supabaseAdmin from '../config/supabaseAdmin.js';
import { PASS_TYPE_LABELS } from '../constants/passes.js';
import { getActiveAddress } from './customer.address.service.js';

export async function getCustomerById(id) {
  const [{ data: profile, error }, { data: roleRows, error: rolesError }, activeAddress] = await Promise.all([
    supabaseAdmin.from('profiles').select('*').eq('id', id).maybeSingle(),
    supabaseAdmin.from('profile_roles').select('role').eq('profile_id', id),
    // Included here so the frontend hydrates the active address from the
    // same /me round trip it already makes on login, instead of a second call.
    getActiveAddress(id),
  ]);

  if (error) throw error;
  if (rolesError) throw rolesError;
  if (!profile) return null;

  return { ...profile, roles: (roleRows ?? []).map((r) => r.role), activeAddress };
}

/**
 * Lists this customer's checkout attempts as invoices, newest first.
 * Scoped strictly to payments.customer_id — never accept a customer id from
 * the client. Returns 'paid' and 'failed'-family rows so the frontend can
 * badge a payment history view; 'pending' rows (abandoned Mollie checkouts)
 * are excluded as noise.
 */
export async function listCustomerInvoices(customerId) {
  const { data, error } = await supabaseAdmin
    .from('payments')
    .select('id, invoice_number, pass_type, amount_cents, currency, status, paid_at, created_at')
    .eq('customer_id', customerId)
    .in('status', ['paid', 'failed', 'canceled', 'expired'])
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data ?? []).map((row) => ({
    id:             row.id,
    invoice_number: row.invoice_number,
    pass_name:      PASS_TYPE_LABELS[row.pass_type] ?? row.pass_type,
    amount_cents:   row.amount_cents,
    currency:       row.currency,
    status:         row.status,
    paid_at:        row.paid_at,
    created_at:     row.created_at,
  }));
}

export async function getActivePassByCustomerId(customerId) {
  const { data, error } = await supabaseAdmin
    .from('passes')
    .select('pass_id, secure_token, pass_type, name, description, status, activation_date, expiration_date, referral_link, customer_name')
    .eq('customer_id', customerId)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;
}
