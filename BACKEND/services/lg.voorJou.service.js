/**
 * services/lg.voorJou.service.js
 *
 * Haarlem pilot "Voor jou": the two server-side pieces of the page. Everything else on Voor jou (unused Gifts, calendar moments,
 * invitations) comes from the existing endpoints, so no second task store exists.
 *   - pickVoorJouQuestion: the one optional proactive question (Q01 / Q02 / Q03) inside the shared caps (lg.questions.service.js).
 *   - getVoorJouSuggestions: the ordinary Discover Gifts for the applied location (same eligibility + "recommended" ranking), with the
 *     latest positive Q03 answer per business as a bounded tie-break. Nothing outside the Discover result can enter the list.
 */
import { listPublishedGifts } from './lg.public.service.js';
import { loadQuestionEvents, listQ03Candidates, pickProactiveQuestion, latestReturnSignals, applyReturnBoost } from './lg.questions.service.js';

export const SUGGESTION_CONTEXTS = ['own', 'gift', 'any'];
const POOL = 12;

/**
 * @param {string} customerId
 * @param {{ sessionId: string|null, context: { occasion?: boolean, preference?: boolean, recipient?: boolean }, now?: Date }} opts
 * @returns {Promise<{ question: object|null, available: boolean }>} available=false while migration 268 is not applied
 */
export async function pickVoorJouQuestion(customerId, { sessionId, context = {}, now = new Date() } = {}) {
  const events = await loadQuestionEvents(customerId, now);
  if (events === null) return { question: null, available: false };
  // Without a session key the one-per-session cap cannot be kept, so nothing proactive is shown.
  if (!sessionId) return { question: null, available: true };
  const q03Candidates = await listQ03Candidates(customerId);
  const picked = pickProactiveQuestion({ events, sessionId, now, context, q03Candidates });
  if (!picked) return { question: null, available: true };
  const { repeat, ...question } = picked; // eslint-disable-line no-unused-vars
  return { question, available: true };
}

/**
 * @param {object} parsed  parseDiscoverQuery() output (location, region selection, filters)
 * @param {{ customerId?: string|null, context?: 'own'|'gift'|'any', limit?: number }} opts
 */
export async function getVoorJouSuggestions(parsed, { customerId = null, context = 'any', limit = 6 } = {}) {
  const result = await listPublishedGifts({ ...parsed, sort: 'recommended', page: 1, limit: POOL });
  let gifts = result.gifts ?? [];
  let boosted = false;
  if (customerId && gifts.length > 1) {
    const signals = await latestReturnSignals(customerId);
    const next = applyReturnBoost(gifts, signals, SUGGESTION_CONTEXTS.includes(context) ? context : 'any');
    boosted = next.some((g, i) => g !== gifts[i]);
    gifts = next;
  }
  return { gifts: gifts.slice(0, limit), total: result.total ?? gifts.length, boosted };
}
