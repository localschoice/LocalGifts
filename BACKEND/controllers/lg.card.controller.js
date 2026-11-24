/**
 * controllers/lg.card.controller.js
 *
 * Review-doc item 6 ("LG Card") — public, non-checkout endpoints: the
 * sellable denomination list (buy-a-card screen) and the recipient's own
 * reveal/ledger view (balance + full transaction history — direct user
 * decision: the customer sees this, not just admin).
 *
 * Direct user follow-up: the card reveal now gets the SAME closed→open
 * unwrap experience as a normal Gift (item 10) — getCardRevealTeaser below
 * mirrors lg.public.controller.js:getRevealTeaser exactly (sender/
 * recipient/message only, never value/balance/QR/history before the
 * recipient actually taps Unwrap).
 */

import { getPlaybackUrl } from '../services/wrapped.video.service.js';
import { listActiveDenominations, getLgCardByToken, getLgCardLedger, getLgCardTeaser } from '../services/lg.card.service.js';
import { generateLgGiftQRBuffer } from '../lib/qr.js';

/** GET /api/lg/cards/reveal/:secure_token/teaser */
export async function getCardRevealTeaser(req, res) {
  try {
    const teaser = await getLgCardTeaser(req.params.secure_token);
    if (!teaser) return res.status(404).json({ error: 'Card not found' });
    return res.status(200).json(teaser);
  } catch (err) {
    console.error('[lg.card] getCardRevealTeaser error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/** GET /api/lg/cards/denominations */
export async function getCardDenominations(req, res) {
  try {
    const denominations = await listActiveDenominations();
    return res.status(200).json({ denominations });
  } catch (err) {
    console.error('[lg.card] getCardDenominations error:', err);
    return res.status(500).json({ error: 'Could not load card prices' });
  }
}

/** GET /api/lg/cards/reveal/:secure_token */
export async function getCardReveal(req, res) {
  try {
    const card = await getLgCardByToken(req.params.secure_token);
    if (!card) return res.status(404).json({ error: 'Card not found' });

    const ledger = await getLgCardLedger(card.id);
    if (!ledger) return res.status(404).json({ error: 'Card not found' });

    const qrBuffer = await generateLgGiftQRBuffer(ledger.gift_id_public);
    const qrCodeBase64 = `data:image/png;base64,${qrBuffer.toString('base64')}`;

    return res.status(200).json({
      gift_id_public: ledger.gift_id_public,
      status: ledger.status,
      value_cents: ledger.value_cents,
      balance_cents: ledger.balance_cents,
      total_redeemed_cents: ledger.total_redeemed_cents,
      outstanding_cents: ledger.outstanding_cents,
      is_gift: ledger.is_gift,
      recipient_name: ledger.recipient_name,
      buyer_name: ledger.buyer_name,
      personal_message: ledger.personal_message,
      video_message_url: await getPlaybackUrl(ledger.video_message_url ?? null), // private bucket: a fresh signed link
      expires_at: ledger.expires_at,
      qr_code_base64: qrCodeBase64,
      redemptions: ledger.redemptions
        .filter((r) => r.result === 'success')
        .map((r) => ({
          amount_cents: r.amount_cents,
          balance_after_cents: r.balance_after_cents,
          location_name: r.location?.name ?? null,
          redeemed_at: r.redeemed_at,
        })),
    });
  } catch (err) {
    console.error('[lg.card] getCardReveal error:', err);
    return res.status(500).json({ error: 'Could not load card' });
  }
}
