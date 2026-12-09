/**
 * services/molliePaymentAccount.service.js
 *
 * Mollie Connect (8 Dec 2026): every later call about a payment (status, refunds) must go to the Mollie account the payment was made
 * on. payments.mollie_account (migration 267) records it; rows from before 267, or without the column, are 'legacy'.
 *
 * Returns { client, params, account }: `params` is merged into every SDK call (testmode for a connected business in test mode).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { MOLLIE_ACCOUNT, connectTestmode, legacyClient, platformClient } from '../lib/mollieAccounts.js';
import { clientForConnection, getConnectionById } from './mollieConnect.service.js';

const columnMissing = (error) => !!error && (['42703', 'PGRST204'].includes(error.code) || /mollie_account|mollie_connection_id/.test(error.message ?? ''));
const LEGACY = Object.freeze({ client: legacyClient, params: {}, account: MOLLIE_ACCOUNT.LEGACY });

async function contextFor(account, connectionId) {
  if (account === MOLLIE_ACCOUNT.CONNECT) {
    const conn = await getConnectionById(connectionId);
    if (!conn) throw Object.assign(new Error('mollie_connection_missing'), { status: 409, code: 'mollie_connection_missing' });
    const client = await clientForConnection(conn);
    return { client, params: connectTestmode() ? { testmode: true } : {}, account, connectionId };
  }
  if (account === MOLLIE_ACCOUNT.LG) return { client: platformClient(MOLLIE_ACCOUNT.LG), params: {}, account };
  return LEGACY;
}

async function readRow(column, value) {
  const { data, error } = await supabaseAdmin.from('payments').select('mollie_account, mollie_connection_id').eq(column, value).maybeSingle();
  if (error) {
    if (columnMissing(error)) return null;
    throw error;
  }
  return data;
}

/** By our payments row id. */
export async function mollieForPaymentRow(paymentRowId) {
  if (!paymentRowId) return LEGACY;
  const row = await readRow('id', paymentRowId);
  return row ? contextFor(row.mollie_account, row.mollie_connection_id) : LEGACY;
}

/** By Mollie's payment id (tr_...). */
export async function mollieForMolliePaymentId(molliePaymentId) {
  const row = molliePaymentId ? await readRow('mollie_payment_id', molliePaymentId) : null;
  return row ? contextFor(row.mollie_account, row.mollie_connection_id) : LEGACY;
}

/**
 * For the webhook. The account arrives as ?account= on the webhook URL. It only chooses where we look: the payment is always re-fetched
 * from Mollie, so a forged value finds nothing. Connect payments are found through our own payments row.
 */
export async function mollieForWebhook(account, molliePaymentId) {
  if (account === MOLLIE_ACCOUNT.LG) return contextFor(MOLLIE_ACCOUNT.LG);
  if (account === MOLLIE_ACCOUNT.CONNECT) {
    const row = await readRow('mollie_payment_id', molliePaymentId);
    if (!row || row.mollie_account !== MOLLIE_ACCOUNT.CONNECT) return null;
    return contextFor(MOLLIE_ACCOUNT.CONNECT, row.mollie_connection_id);
  }
  return LEGACY;
}

