/**
 * controllers/lg.voorJou.controller.js
 *
 * Haarlem pilot "Voor jou" (migration 268). Signed-in routes (routes/lg.customer.js): the one proactive question, question events and
 * the Q03 answer. Public route (routes/lg.js, optional auth): the Gift suggestions for the applied location.
 */
import { parseDiscoverQuery } from './lg.public.controller.js';
import { pickVoorJouQuestion, getVoorJouSuggestions } from '../services/lg.voorJou.service.js';
import { recordQuestionEvent, submitReturnFeedback, validSessionId } from '../services/lg.questions.service.js';

const flag = (v) => v === '1' || v === 'true';

function send(res, err, tag) {
  if (err.status && err.code) return res.status(err.status).json({ error: err.code, message: err.message });
  console.error(`[voor-jou] ${tag} error`, err);
  return res.status(500).json({ error: 'Internal server error' });
}

/** GET /api/lg/me/voor-jou/question?session_id=&known_occasion=1&known_preference=1&known_recipient=1 */
export async function getVoorJouQuestion(req, res) {
  try {
    res.set('Cache-Control', 'private, no-store');
    const result = await pickVoorJouQuestion(req.customer.customerId, {
      sessionId: validSessionId(req.query.session_id),
      context: { occasion: flag(req.query.known_occasion), preference: flag(req.query.known_preference), recipient: flag(req.query.known_recipient) },
    });
    return res.status(200).json(result);
  } catch (err) {
    return send(res, err, 'question');
  }
}

/** POST /api/lg/me/questions/events { question_id, event: shown|answered|skipped, proactive, placement, session_id, answer, gift_instance_id } */
export async function postQuestionEvent(req, res) {
  try {
    res.set('Cache-Control', 'private, no-store');
    return res.status(200).json(await recordQuestionEvent(req.customer.customerId, req.body ?? {}));
  } catch (err) {
    return send(res, err, 'event');
  }
}

/** POST /api/lg/me/return-feedback { gift_instance_id, options: [return|give|maybe|prefer_new], session_id, placement, proactive } */
export async function postReturnFeedback(req, res) {
  try {
    res.set('Cache-Control', 'private, no-store');
    const b = req.body ?? {};
    const shape = await submitReturnFeedback(req.customer.customerId, {
      giftInstanceId: b.gift_instance_id, options: b.options, sessionId: b.session_id, placement: b.placement, proactive: b.proactive,
    });
    return res.status(201).json(shape);
  } catch (err) {
    return send(res, err, 'return-feedback');
  }
}

/** GET /api/lg/voor-jou/suggestions - the /api/lg/gifts location + filter params, plus context=own|gift and limit (max 12). */
export async function getVoorJouSuggestionsHandler(req, res) {
  try {
    const parsed = parseDiscoverQuery({ ...req.query, sort: 'recommended' });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const limit = Math.min(12, Math.max(1, parseInt(req.query.limit, 10) || 6));
    // world=kids is parsed by parseDiscoverQuery and applied by listPublishedGifts (only Kids-approved Gifts).
    if (req.customer || parsed.kids) res.set('Cache-Control', 'private, no-store');
    const result = await getVoorJouSuggestions(parsed, { customerId: req.customer?.customerId ?? null, context: req.query.context, limit });
    return res.status(200).json(result);
  } catch (err) {
    return send(res, err, 'suggestions');
  }
}
