/**
 * services/lg.questions.service.js
 *
 * Haarlem pilot "Voor jou" (brief V7.2 START p3, 03_Question_Library.csv, client answers 10 Dec 2026): the shared exposure rules for the
 * short questions Q01-Q03 and the Q03 "Voor herhaling vatbaar?" answers. One table of events (lg_question_events, migration 268) is the
 * only state; caps and cooldowns are derived from it, so another surface (Q04 on the redemption screen) can read the same history.
 *
 *   - Q01-Q03 share one proactive budget: at most one per session and two per rolling 7 days. Customer-initiated choice help
 *     (proactive = false) never counts and is never blocked.
 *   - A skip starts a cooldown: Q01 / Q02 7 days per question type (any placement), Q03 14 days per business.
 *   - Q03 is answered once per issued Gift (lg_return_feedback unique per customer + Gift); the latest answer per business is the signal.
 *
 * Migration 268 may not be applied yet: every read treats a missing table / column as "feature off" (no question, no signal) and never
 * breaks the screen that asked.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';

export const PROACTIVE_QUESTIONS = ['Q01', 'Q02', 'Q03'];
export const QUESTION_EVENTS = ['shown', 'answered', 'skipped', 'refused'];
export const QUESTION_PLACEMENTS = ['voor_jou', 'home', 'discover', 'give', 'redemption_success'];
export const QUESTION_OPTIONS = {
  Q01: ['together', 'experience', 'me_time', 'surprise'],
  Q02: ['myself', 'someone_else', 'together'],
  Q03: ['return', 'give', 'maybe', 'prefer_new'],
};
export const EXPOSURE_CAPS = { perSession: 1, perWindow: 2, windowDays: 7 };
/** Skip cooldown in days. Q03 counts per business (location), Q01 / Q02 per question type across placements. */
export const SKIP_COOLDOWN_DAYS = { Q01: 7, Q02: 7, Q03: 14 };
const DAY_MS = 86400000;
const SESSION_RE = /^[A-Za-z0-9_-]{8,80}$/;

export function serviceError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

/** Missing table / column / relation (migration 268 not applied yet). */
export function isMissingSchema(error) {
  if (!error) return false;
  if (['42P01', '42703', 'PGRST200', 'PGRST204', 'PGRST205'].includes(error.code)) return true;
  return /lg_question_events|lg_return_feedback|verified_redeemer/.test(error.message ?? '') && /does not exist|schema cache|could not find/i.test(error.message ?? '');
}

export const validSessionId = (s) => (typeof s === 'string' && SESSION_RE.test(s) ? s : null);
const ms = (iso) => Date.parse(iso ?? '') || 0;
const isProactiveCapped = (e) => e.proactive !== false && PROACTIVE_QUESTIONS.includes(e.question_id);

// ─── Pure exposure rules (unit tested) ──────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The shared Q01-Q03 budget. A "show" is one question in one session (the same card seen again in that session is not a second one).
 * @returns {{ sessionShown: object|null, sessionUsed: boolean, windowCount: number, canShowNew: boolean }}
 */
export function exposureBudget(events, { sessionId, now = new Date() } = {}) {
  const since = now.getTime() - EXPOSURE_CAPS.windowDays * DAY_MS;
  const shown = events.filter((e) => e.event === 'shown' && isProactiveCapped(e));
  const keys = new Set();
  for (const e of shown) if (ms(e.created_at) > since) keys.add(`${e.session_id ?? e.id}:${e.question_id}`);
  const inSession = sessionId ? shown.filter((e) => e.session_id === sessionId).sort((a, b) => ms(b.created_at) - ms(a.created_at)) : [];
  const sessionUsed = inSession.length >= EXPOSURE_CAPS.perSession;
  return { sessionShown: inSession[0] ?? null, sessionUsed, windowCount: keys.size, canShowNew: !sessionUsed && keys.size < EXPOSURE_CAPS.perWindow };
}

/** A proactive skip of this question (Q03: at this business) inside its cooldown. Customer-initiated skips never block. */
export function inSkipCooldown(events, questionId, { locationId = null, now = new Date() } = {}) {
  const days = SKIP_COOLDOWN_DAYS[questionId];
  if (!days) return false;
  const since = now.getTime() - days * DAY_MS;
  return events.some((e) => e.event === 'skipped' && e.proactive !== false && e.question_id === questionId
    && (questionId !== 'Q03' || e.location_id === locationId) && ms(e.created_at) > since);
}

/** Answered or skipped in this session (the card then stays closed for the rest of the session). */
export function closedInSession(events, sessionId, questionId, locationId = null) {
  if (!sessionId) return false;
  return events.some((e) => e.session_id === sessionId && e.question_id === questionId && ['answered', 'skipped', 'refused'].includes(e.event)
    && (questionId !== 'Q03' || e.location_id === locationId));
}

/**
 * Which proactive question (if any) Voor jou may show now.
 * `context` = what the current Give session already knows ({ occasion, preference, recipient }): a known answer is never asked again.
 * `q03Candidates` = verified redemptions without an answer ({ gift_instance_id, location_id, location_name }), newest first.
 * Order: Q03 (a real experience to rate) > Q01 (no occasion / mood yet) > Q02 (recipient unknown). A changed intent may pick another
 * question, but only inside the same caps and cooldowns.
 * Q03 waits until a later visit (brief: "earliest next session"): a redemption counts only once it is Q03_MIN_AGE_MS old, so the success
 * screen's own question (Q04) is never followed straight away by Q03.
 */
export const Q03_MIN_AGE_MS = 60 * 60 * 1000;
export function pickProactiveQuestion({ events = [], sessionId, now = new Date(), context = {}, q03Candidates = [] } = {}) {
  const eligibleQ03 = q03Candidates.filter((c) => (!c.redeemed_at || ms(now) - ms(c.redeemed_at) >= Q03_MIN_AGE_MS) && !inSkipCooldown(events, 'Q03', { locationId: c.location_id, now }) && !closedInSession(events, sessionId, 'Q03', c.location_id));
  const q01Relevant = !context.occasion && !context.preference;
  const q02Relevant = !context.recipient;
  const eligible = (q, loc = null) => !inSkipCooldown(events, q, { locationId: loc, now }) && !closedInSession(events, sessionId, q, loc);

  const budget = exposureBudget(events, { sessionId, now });
  if (budget.sessionShown) {
    // The session's one question: shown again until it is answered or skipped, then nothing else this session.
    const s = budget.sessionShown;
    if (s.question_id === 'Q03') {
      const c = eligibleQ03.find((x) => x.gift_instance_id === s.gift_instance_id) ?? null;
      return c ? { question_id: 'Q03', ...c, repeat: true } : null;
    }
    if (s.question_id === 'Q01' && q01Relevant && eligible('Q01')) return { question_id: 'Q01', repeat: true };
    if (s.question_id === 'Q02' && q02Relevant && eligible('Q02')) return { question_id: 'Q02', repeat: true };
    return null;
  }
  if (!budget.canShowNew) return null;
  if (eligibleQ03.length) return { question_id: 'Q03', ...eligibleQ03[0], repeat: false };
  if (q01Relevant && eligible('Q01')) return { question_id: 'Q01', repeat: false };
  if (q02Relevant && eligible('Q02')) return { question_id: 'Q02', repeat: false };
  return null;
}

/**
 * Q03 options: "Hier kom ik graag terug" + "Leuk om cadeau te geven" may be combined; "Misschien" and "Liever iets nieuws ontdekken" are
 * exclusive. Returns the lg_return_feedback shape or throws 400 invalid_answer.
 */
export function normalizeQ03Answer(options) {
  const list = [...new Set(Array.isArray(options) ? options : [])];
  if (!list.length || !list.every((o) => QUESTION_OPTIONS.Q03.includes(o))) throw serviceError(400, 'invalid_answer', 'Choose one of the options');
  const exclusive = list.filter((o) => o === 'maybe' || o === 'prefer_new');
  if (exclusive.length) {
    if (list.length > 1) throw serviceError(400, 'invalid_answer', '"Maybe" and "Prefer new" cannot be combined with another option');
    return { answer: exclusive[0], would_return: false, would_give: false };
  }
  return { answer: 'positive', would_return: list.includes('return'), would_give: list.includes('give') };
}

/**
 * The latest Q03 answer per business decides its signal; a later "Maybe" / "Prefer new" removes an earlier positive one.
 * @returns {Map<string, { would_return: boolean, would_give: boolean }>} positive signals only
 */
export function latestSignalsFromRows(rows) {
  const latest = new Map();
  for (const r of [...rows].sort((a, b) => ms(b.created_at) - ms(a.created_at))) if (!latest.has(r.location_id)) latest.set(r.location_id, r);
  const out = new Map();
  for (const [loc, r] of latest) if (r.answer === 'positive' && (r.would_return || r.would_give)) out.set(loc, { would_return: !!r.would_return, would_give: !!r.would_give });
  return out;
}

/**
 * Bounded tie-break among ALREADY eligible, already ranked Gifts (nothing is added or removed): a Gift of a business with a matching
 * positive signal moves up at most `maxShift` places. Would-return counts for own use, would-give for gifting, both when the context is
 * unknown ('any'). `locationOf` reads the business id of a Gift.
 */
export function applyReturnBoost(gifts, signals, context = 'any', { maxShift = 2, locationOf = (g) => g.location?.id ?? g.location_id } = {}) {
  if (!signals?.size || !gifts.length) return gifts;
  const boosted = (g) => {
    const s = signals.get(locationOf(g));
    if (!s) return false;
    return (context !== 'gift' && s.would_return) || (context !== 'own' && s.would_give);
  };
  return gifts
    .map((g, i) => ({ g, i, score: boosted(g) ? i - maxShift - 0.5 : i }))
    .sort((a, b) => a.score - b.score || a.i - b.i)
    .map((x) => x.g);
}

// ─── Data access ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The customer's question events of the last 30 days (enough for every cap / cooldown). null = table missing (feature off). */
export async function loadQuestionEvents(customerId, now = new Date()) {
  const since = new Date(now.getTime() - 30 * DAY_MS).toISOString();
  const { data, error } = await supabaseAdmin
    .from('lg_question_events')
    .select('id, question_id, event, proactive, placement, location_id, gift_instance_id, session_id, created_at')
    .eq('customer_id', customerId)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) {
    if (isMissingSchema(error)) return null;
    throw error;
  }
  return data ?? [];
}

/**
 * Record one question event for a signed-in customer. Q03 answers go through submitReturnFeedback (which records its own 'answered').
 * Returns { recorded: boolean } (false when migration 268 is not applied yet).
 */
export async function recordQuestionEvent(customerId, body = {}) {
  const questionId = body.question_id;
  if (!PROACTIVE_QUESTIONS.includes(questionId)) throw serviceError(400, 'invalid_question', 'Unknown question');
  if (!['shown', 'answered', 'skipped'].includes(body.event)) throw serviceError(400, 'invalid_event', 'Unknown event');
  if (questionId === 'Q03' && body.event === 'answered') throw serviceError(400, 'use_return_feedback', 'Answer Q03 through /me/return-feedback');
  const placement = QUESTION_PLACEMENTS.includes(body.placement) ? body.placement : 'voor_jou';
  const proactive = body.proactive !== false;
  let answer = null;
  if (body.event === 'answered') {
    if (!QUESTION_OPTIONS[questionId].includes(body.answer)) throw serviceError(400, 'invalid_answer', 'Unknown option');
    answer = { option: body.answer };
  }
  const row = {
    customer_id: customerId,
    question_id: questionId,
    event: body.event,
    proactive,
    placement,
    session_id: validSessionId(body.session_id),
    answer,
    location_id: questionId === 'Q03' && typeof body.location_id === 'string' ? body.location_id : null,
    gift_instance_id: questionId === 'Q03' && typeof body.gift_instance_id === 'string' ? body.gift_instance_id : null,
  };
  if (questionId === 'Q03') {
    if (!row.gift_instance_id) throw serviceError(400, 'gift_required', 'Q03 needs the issued Gift');
    const redemption = await findVerifiedRedemption(customerId, row.gift_instance_id);
    if (!redemption) throw serviceError(404, 'not_eligible', 'No verified redemption for this Gift');
    row.location_id = redemption.location_id;
  }
  const { error } = await supabaseAdmin.from('lg_question_events').insert(row);
  if (error) {
    if (isMissingSchema(error)) return { recorded: false };
    throw error;
  }
  return { recorded: true };
}

/** The customer's own successful, verified redemption of this issued Gift (latest), or null. Missing column = null. */
export async function findVerifiedRedemption(customerId, giftInstanceId) {
  const { data, error } = await supabaseAdmin
    .from('gift_redemptions')
    .select('id, gift_instance_id, location_id, redeemed_at')
    .eq('gift_instance_id', giftInstanceId)
    .eq('verified_redeemer_profile_id', customerId)
    .eq('result', 'success')
    .order('redeemed_at', { ascending: false })
    .limit(1);
  if (error) {
    if (isMissingSchema(error)) return null;
    throw error;
  }
  return data?.[0] ?? null;
}

const CLOSED_INSTANCE = ['refunded', 'cancelled'];

/**
 * Verified successful redemptions by this customer whose issued Gift has no Q03 answer yet, newest first, one per issued Gift.
 * A review of the same Gift does not exclude it (client answer 10 Dec: return intent and review are different insights).
 */
export async function listQ03Candidates(customerId) {
  const { data, error } = await supabaseAdmin
    .from('gift_redemptions')
    .select('id, gift_instance_id, location_id, redeemed_at, location:locations(id, name), gift_instance:gift_instances(id, status)')
    .eq('verified_redeemer_profile_id', customerId)
    .eq('result', 'success')
    .order('redeemed_at', { ascending: false })
    .limit(50);
  if (error) {
    if (isMissingSchema(error)) return [];
    throw error;
  }
  const rows = (data ?? []).sort((a, b) => ms(b.redeemed_at) - ms(a.redeemed_at));
  const ids = [...new Set(rows.map((r) => r.gift_instance_id))];
  if (!ids.length) return [];
  const { data: answered, error: fbError } = await supabaseAdmin.from('lg_return_feedback').select('gift_instance_id').eq('customer_id', customerId).in('gift_instance_id', ids);
  if (fbError) {
    if (isMissingSchema(fbError)) return [];
    throw fbError;
  }
  const done = new Set((answered ?? []).map((r) => r.gift_instance_id));
  const seen = new Set();
  const out = [];
  for (const r of rows) {
    if (seen.has(r.gift_instance_id) || done.has(r.gift_instance_id)) continue;
    seen.add(r.gift_instance_id);
    if (CLOSED_INSTANCE.includes(r.gift_instance?.status)) continue;
    out.push({ gift_instance_id: r.gift_instance_id, location_id: r.location_id, location_name: r.location?.name ?? r.gift_instance?.location?.name ?? null, redeemed_at: r.redeemed_at });
  }
  return out;
}

/** Store a Q03 answer (once per issued Gift) and its 'answered' event. 409 already_answered on a second answer for the same Gift. */
export async function submitReturnFeedback(customerId, { giftInstanceId, options, sessionId, placement = 'voor_jou', proactive = true } = {}) {
  const shape = normalizeQ03Answer(options);
  if (typeof giftInstanceId !== 'string' || !giftInstanceId) throw serviceError(400, 'gift_required', 'Q03 needs the issued Gift');
  const redemption = await findVerifiedRedemption(customerId, giftInstanceId);
  if (!redemption) throw serviceError(404, 'not_eligible', 'No verified redemption for this Gift');
  // Readable 409 for the common case; the unique index (customer, Gift) still decides a double submit.
  const { data: existing, error: readError } = await supabaseAdmin.from('lg_return_feedback').select('id').eq('customer_id', customerId).eq('gift_instance_id', giftInstanceId).limit(1);
  if (readError && isMissingSchema(readError)) throw serviceError(503, 'feedback_unavailable', 'Feedback is not available yet');
  if (readError) throw readError;
  if (existing?.length) throw serviceError(409, 'already_answered', 'This Gift already has an answer');
  const { error } = await supabaseAdmin.from('lg_return_feedback').insert({
    customer_id: customerId, location_id: redemption.location_id, gift_instance_id: giftInstanceId, ...shape,
  });
  if (error) {
    if (error.code === '23505') throw serviceError(409, 'already_answered', 'This Gift already has an answer');
    if (isMissingSchema(error)) throw serviceError(503, 'feedback_unavailable', 'Feedback is not available yet');
    throw error;
  }
  const { error: evError } = await supabaseAdmin.from('lg_question_events').insert({
    customer_id: customerId, question_id: 'Q03', event: 'answered', proactive: proactive !== false,
    placement: QUESTION_PLACEMENTS.includes(placement) ? placement : 'voor_jou', session_id: validSessionId(sessionId),
    location_id: redemption.location_id, gift_instance_id: giftInstanceId, answer: { options: [...new Set(options)] },
  });
  if (evError && !isMissingSchema(evError)) console.error('[questions] Q03 answered event not recorded', evError);
  return shape;
}

/** Positive Q03 signals per business for this customer (empty when the table is missing). */
export async function latestReturnSignals(customerId) {
  const { data, error } = await supabaseAdmin
    .from('lg_return_feedback')
    .select('location_id, answer, would_return, would_give, created_at')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) {
    if (isMissingSchema(error)) return new Map();
    throw error;
  }
  return latestSignalsFromRows(data ?? []);
}
