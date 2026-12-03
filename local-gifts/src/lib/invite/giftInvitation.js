/**
 * Gift Reveal & Invite integration (client brief FINAL V9, 3 Dec 2026): the Invitation card type inside the Gift checkout (Step 2).
 * Mirrors BACKEND/services/lg.giftInvitation.service.js. Smart defaults (brief section 8) are plain rules on existing data, no AI:
 *   location  the issuing business + its address, only when the Gift can be used on site at an address (a visit location)
 *   wording   one of the approved example lines, picked from the Gift's category
 * A suggestion is only ever applied to a field the buyer has not touched; once a field was edited or removed it is never filled again.
 */
import { draftFromFormat, lineId, isHex, MAX_LINES, viewOf } from './model';
import { formatStoreAddress } from '@/lib/storeAddress';

export const CARD_TYPE = Object.freeze({ CARD: 'card', INVITATION: 'invitation' });
export const INVITE_STEPS = ['moment', 'front', 'details'];

/** The usage modes of a Gift as the Gift page shows them (its own choice, else the business preferences, else the old setting). */
function usageModes(gift) {
  const own = Array.isArray(gift?.usage_options) && gift.usage_options.length ? gift.usage_options : null;
  const business = Array.isArray(gift?.business_usage_options) && gift.business_usage_options.length ? gift.business_usage_options : null;
  const service = Array.isArray(gift?.location?.service_location) ? gift.location.service_location : [];
  if (own) return own;
  if (business) return business;
  return [...(!service.length || service.includes('at_business') ? ['on_site'] : []), ...(service.includes('at_home') ? ['at_home'] : [])];
}

/** The business as the invitation's place, or null when the Gift has no visit location (no address, or not usable on site). */
export function suggestedLocation(gift) {
  const loc = gift?.location;
  if (!loc?.name || !String(loc.address ?? '').trim()) return null;
  if (!usageModes(gift).includes('on_site')) return null;
  const city = typeof loc.city === 'string' ? loc.city : loc.city?.name ?? null;
  const lat = loc.coordinates?.lat ?? (Array.isArray(loc.coordinates) ? loc.coordinates[1] : null);
  const lng = loc.coordinates?.lng ?? (Array.isArray(loc.coordinates) ? loc.coordinates[0] : null);
  return {
    place_name: String(loc.name).slice(0, 100),
    address: (formatStoreAddress(loc.address, city) || String(loc.address)).slice(0, 300),
    lat: Number.isFinite(Number(lat)) && lat != null ? Number(lat) : null,
    lng: Number.isFinite(Number(lng)) && lng != null ? Number(lng) : null,
  };
}

/** One of the approved example lines, chosen from the Gift's category (eat & drink / wellness and services / everything else). */
export function suggestedMessage(gift, t) {
  const category = gift?.category ?? null;
  if (category === 'eat_drink') return t('gi.suggest.eat', 'I’m taking you out for dinner');
  if (category === 'services') return t('gi.suggest.relax', 'Time to completely unwind. Will you join me?');
  return t('gi.suggest.together', 'Shall we do something fun together?');
}

/** Applies the suggestions to the fields the buyer has not touched. Never overwrites, never refills a removed value. */
export function applySuggestions(draft, { gift, t, touched = {} }) {
  if (!draft) return draft;
  let next = draft;
  const loc = touched.location ? null : suggestedLocation(gift);
  if (loc) next = { ...next, ...loc, location_note: next.location_note ?? '' };
  if (!touched.message) next = { ...next, message: suggestedMessage(gift, t) };
  return next;
}

/** A new draft for a moment; when switching moments, everything the buyer filled in themselves is kept. */
export function draftForMoment(format, { locale, senderName, previous = null, touched = {}, gift, t }) {
  const fresh = { ...draftFromFormat(format, locale, senderName), wishlist_on: false, wishlist_consent: false };
  if (!previous) return applySuggestions(fresh, { gift, t, touched });
  const kept = {
    ...fresh,
    sender_name: previous.sender_name ?? fresh.sender_name,
    event_date: previous.event_date ?? '',
    start_time: previous.start_time ?? '',
    end_time: previous.end_time ?? '',
    address: previous.address ?? '',
    lat: previous.lat ?? null,
    lng: previous.lng ?? null,
    place_name: previous.place_name ?? '',
    location_note: previous.location_note ?? '',
    rsvp_enabled: !!previous.rsvp_enabled,
    rsvp_deadline: previous.rsvp_deadline ?? '',
    rsvp_allow_guests: !!previous.rsvp_allow_guests,
    message: touched.message ? previous.message ?? '' : fresh.message,
    front: previous.front?.mode === 'photo' && previous.front.photo_url ? { ...fresh.front, mode: 'photo', photo_url: previous.front.photo_url } : fresh.front,
  };
  // the location was already decided (suggested, edited or removed): only an untouched, still empty one gets the suggestion
  return applySuggestions(kept, { gift, t, touched: { ...touched, location: touched.location || !!kept.address } });
}

/** Which suggestion-carrying fields a draft change touched (an edit or a removal by the buyer). */
export function touchedBy(prev, next) {
  if (!prev || !next) return {};
  const out = {};
  if ((prev.message ?? '') !== (next.message ?? '')) out.message = true;
  if (['address', 'place_name', 'location_note', 'lat', 'lng'].some((k) => (prev[k] ?? '') !== (next[k] ?? ''))) out.location = true;
  return out;
}

/** A draft saved on the checkout intent back into the editor's shape (line ids, defaults). */
export function hydrateDraft(saved) {
  if (!saved || typeof saved !== 'object') return null;
  const front = saved.front ?? {};
  return {
    id: null,
    token: null,
    format_key: saved.format_key ?? null,
    locale: saved.locale === 'en' ? 'en' : 'nl',
    title: saved.title ?? '',
    front: {
      mode: front.mode === 'photo' ? 'photo' : 'color',
      bg_color: isHex(front.bg_color) ? front.bg_color : '#F7F1E8',
      photo_url: front.photo_url ?? null,
      lines: (Array.isArray(front.lines) ? front.lines : []).slice(0, MAX_LINES).map((l) => ({ id: lineId(), text: l?.text ?? '', font: l?.font ?? 'sans', size: Number(l?.size) || 24, color: isHex(l?.color) ? l.color : '#3A1F1D' })),
    },
    message: saved.message ?? '',
    sender_name: saved.sender_name ?? '',
    event_date: saved.event_date ?? '',
    start_time: saved.start_time ?? '',
    end_time: saved.end_time ?? '',
    address: saved.address ?? '',
    lat: saved.lat ?? null,
    lng: saved.lng ?? null,
    place_name: saved.place_name ?? '',
    location_note: saved.location_note ?? '',
    emoji: saved.emoji ?? null,
    rsvp_enabled: !!saved.rsvp_enabled,
    rsvp_deadline: saved.rsvp_deadline ?? '',
    rsvp_allow_guests: !!saved.rsvp_allow_guests,
    wishlist_on: false, // never on a Gift-linked invitation (V9 section 9)
    wishlist_consent: false,
  };
}

/** The draft as it is saved on the checkout intent (the server sanitizes it again when the invitation is created). */
export function draftPayload(d) {
  if (!d) return null;
  const { id, token, wishlist_on, wishlist_consent, ...rest } = d;
  return { ...rest, front: { ...d.front, lines: d.front.lines.map(({ text, font, size, color }) => ({ text, font, size, color })) } };
}

/** The draft as the Reveal / preview renders it (the public invitation shape). */
export const invitationView = (d) => (d ? { ...viewOf({ ...d, wishlist_on: false }), wishlist: null } : null);
