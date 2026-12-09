/**
 * Mollie Connect (8 Dec 2026): which status card a business sees, from GET /api/business/mollie. The server's `state` wins, with two
 * client rules from the brief: a `refresh_failed` error on a connection that is not ready asks to link again (state 'error'), and a
 * `methods_missing` error outside needs_data / in_review asks to switch on iDEAL and Apple Pay (state 'setup_incomplete').
 */
export const MOLLIE_STATES = ['not_connected', 'needs_data', 'in_review', 'setup_incomplete', 'error', 'ready'];

export function mollieDisplayState(status) {
  if (!status) return null;
  const state = MOLLIE_STATES.includes(status.state) ? status.state : 'not_connected';
  if (status.ready) return 'ready';
  if (state === 'error' || status.last_error === 'refresh_failed') return 'error';
  if (state === 'needs_data' || state === 'in_review' || state === 'not_connected') return state;
  if (status.last_error === 'methods_missing') return 'setup_incomplete';
  return state === 'ready' ? 'setup_incomplete' : state;
}
