/**
 * Self Receive checkout V3 (client brief, 3 Dec 2026): the optional Invitation on Step 3 of Zelf ontvangen.
 *
 * Scope: a saved invitation draft belongs to the purchase mode it was saved in. The server stamps it ('self' | 'gift', BACKEND
 * lg.giftInvitation.service.js) and only uses a draft for an order paid in that mode. On the client:
 *   - Send as a Gift never opens a Self Receive draft (its own chooser starts empty, as before);
 *   - the saved Self Receive draft is also kept for this browser session (the checkout itself lives in sessionStorage too), so switching to
 *     Send as a Gift and back before paying brings it back on Step 3;
 *   - "Verwijderen" marks it removed, so an explicitly removed draft never comes back.
 */
import { CARD_TYPE, hydrateDraft, suggestedLocation } from '@/lib/invite/giftInvitation';

const key = (intentId) => `lg-self-invite:${intentId}`;

/** The scope of the draft saved on an intent: the server stamp, else (a draft from before V3) the mode the intent is in. */
export function draftScopeOf(intent) {
  if (!intent?.invitation_draft) return null;
  const s = intent.invitation_scope ?? intent.invitation_draft.scope ?? null;
  if (s === 'self' || s === 'gift') return s;
  return intent.is_gift ? 'gift' : 'self';
}

/** The Self Receive invitation of an intent (editor shape), or null: the type chosen, a Self Receive draft, a Gift Reveal on. */
export function selfInvitationOf(intent) {
  if (!intent || intent.is_gift || !intent.card_types_available || intent.card_type !== CARD_TYPE.INVITATION) return null;
  if (intent.personalisation_mode === 'none' || intent.card_enabled === false || draftScopeOf(intent) !== 'self') return null;
  return hydrateDraft(intent.invitation_draft);
}

/** A Self Receive purchase that already has a Personal card Gift Reveal (from before V3): it keeps the older Step 3 block. */
export function hasLegacySelfCard(intent) {
  if (!intent || intent.is_gift) return false;
  const on = (intent.personalisation_mode === 'guided' || intent.personalisation_mode === 'editor') && intent.card_enabled !== false;
  return on && !selfInvitationOf(intent);
}

export function rememberSelfInvitation(intentId, draftPayload) {
  if (!intentId || !draftPayload) return;
  try { sessionStorage.setItem(key(intentId), JSON.stringify({ draft: draftPayload })); } catch { /* private mode: not kept */ }
}

export function forgetSelfInvitation(intentId) {
  if (!intentId) return;
  try { sessionStorage.setItem(key(intentId), JSON.stringify({ removed: true })); } catch { /* private mode */ }
}

/** @returns {{ draft: object } | { removed: true } | null} */
export function readSelfInvitation(intentId) {
  if (!intentId) return null;
  try { return JSON.parse(sessionStorage.getItem(key(intentId)) ?? 'null'); } catch { return null; }
}

function inDays(n) {
  const d = new Date(Date.now() + n * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The sample invitation behind "Bekijk voorbeeld" (before an invitation exists): the approved "Samen tafelen" format with a sample sender,
 * a date two weeks ahead, the Gift's business as the place when it has a visit location, and RSVP on (it is optional in the editor).
 * Static, never saved and never sent anywhere.
 */
export function sampleInvitationDraft(locale, gift = null) {
  const en = locale === 'en';
  const loc = suggestedLocation(gift);
  return hydrateDraft({
    format_key: 'samen_tafelen',
    locale: en ? 'en' : 'nl',
    title: en ? 'Dinner together' : 'Samen tafelen',
    front: {
      mode: 'color',
      bg_color: '#F3E7D7',
      lines: [
        { text: en ? 'INVITATION' : 'UITNODIGING', font: 'sans', size: 13, color: '#9B1C2C' },
        { text: en ? 'Dinner' : 'Samen', font: 'script', size: 40, color: '#3A1F1D' },
        { text: en ? 'together' : 'tafelen', font: 'serif', size: 52, color: '#3A1F1D' },
      ],
    },
    message: en ? 'An evening of good food and great company. Will you join me at the table?' : 'Een avond met lekker eten en goed gezelschap. Schuif je aan?',
    sender_name: 'Desiree',
    event_date: inDays(14),
    start_time: '19:00',
    end_time: '',
    ...(loc ?? { place_name: en ? 'Your local restaurant' : 'Jouw lokale restaurant', address: '' }),
    rsvp_enabled: true,
    rsvp_deadline: '',
    rsvp_allow_guests: false,
  });
}
