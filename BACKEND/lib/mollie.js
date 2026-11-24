/**
 * lib/mollie.js
 *
 * Initialises and exports the Mollie API client.
 * Uses OAuth access token (not API key) — required for this project.
 *
 * Usage:
 *   import mollieClient from '../lib/mollie.js';
 *   const payment = await mollieClient.payments.create({ ... });
 */

import { createMollieClient } from '@mollie/api-client';

const { MOLLIE_API_ACCESS_TOKEN } = process.env;

if (!MOLLIE_API_ACCESS_TOKEN) {
  console.error('[Mollie] MOLLIE_API_ACCESS_TOKEN is not set in .env');
  process.exit(1);
}

const mollieClient = createMollieClient({ accessToken: MOLLIE_API_ACCESS_TOKEN });

console.log('[Mollie] Client initialised');

export default mollieClient;
