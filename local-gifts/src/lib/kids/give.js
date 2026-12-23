/**
 * LocalGifts for Kids (phase 1) - Give. A child chooses a present for someone they love, together with an adult. The Kids Give page
 * starts with "Who would you like to make smile?" (recipient tiles), then the existing Give steps run under /kids/give/... with the
 * Kids subset of occasions below. Matching stays the existing engine; the server only returns display-safe Kids Gifts (kids_use=display).
 */

/**
 * Recipient tiles (client copy give.mum ... give.other). `relationship` is the existing checkout relationship (lib/calendarGive.js
 * RELATIONSHIP_KEYS) so the adult finds it prefilled at checkout; the recipient's name and address stay adult-only.
 */
export const KIDS_RECIPIENTS = [
  { key: 'mum', labelKey: 'kids.give.mum', relationship: 'family', tone: 'bg-rose-100 text-rose-600' },
  { key: 'dad', labelKey: 'kids.give.dad', relationship: 'family', tone: 'bg-sky-100 text-sky-600' },
  { key: 'grandparents', labelKey: 'kids.give.grandparents', relationship: 'family', tone: 'bg-amber-100 text-amber-700' },
  { key: 'friend', labelKey: 'kids.give.friend', relationship: 'friend', tone: 'bg-emerald-100 text-emerald-700' },
  { key: 'sibling', labelKey: 'kids.give.sibling', relationship: 'family', tone: 'bg-violet-100 text-violet-600' },
  { key: 'other', labelKey: 'kids.give.other', relationship: 'other', tone: 'bg-orange-100 text-orange-600' },
];

/**
 * The Kids occasions (client copy give.birthday ... give.just), each mapped onto an existing Give Moment. "To do something fun together"
 * is the existing Together interest on top of Zomaar. Moments a child does not give for (For myself, Holidays, Something to celebrate,
 * Success & new start) are not offered in Kids; refinement chips (Valentine's Day, wedding day, ...) are not offered either.
 */
export const KIDS_OCCASIONS = [
  { key: 'birthday', labelKey: 'kids.give.birthday', moment: 'birthday', img: 'm-birthday' },
  { key: 'thanks', labelKey: 'kids.give.thanks', moment: 'thank_you', img: 'm-thank_you' },
  { key: 'love', labelKey: 'kids.give.love', moment: 'love', img: 'm-love' },
  { key: 'cheer', labelKey: 'kids.give.cheer', moment: 'support', img: 'm-support' },
  { key: 'together', labelKey: 'kids.give.together', moment: 'just_because', preference: 'together', img: 'p-together' },
  { key: 'just', labelKey: 'kids.give.just', moment: 'just_because', img: 'm-just_because' },
];
export const KIDS_MOMENT_KEYS = [...new Set(KIDS_OCCASIONS.map((o) => o.moment))];

/** Only the Moments offered in Kids (used where the existing screens list every Moment, e.g. "Change your choices"). */
export function kidsMoments(moments) {
  return (moments ?? []).filter((m) => KIDS_MOMENT_KEYS.includes(m.key));
}

/** Which Kids occasion the current Give answers stand for (null when none / a neutral "not sure yet"). */
export function kidsOccasionOf({ momentKey, momentNeutral, preferenceKeys }) {
  if (!momentKey || momentNeutral) return null;
  const together = (preferenceKeys ?? []).includes('together');
  return KIDS_OCCASIONS.find((o) => o.moment === momentKey && (o.moment !== 'just_because' || Boolean(o.preference) === together))?.key ?? null;
}

/** The Give answers patch for a Kids occasion (the moment, explicit; Together added when that tile is chosen). */
export function kidsOccasionPatch(option, { preferenceKeys = [] } = {}, hasTogether = true) {
  const prefs = option.preference && hasTogether && !preferenceKeys.includes(option.preference) ? [...preferenceKeys, option.preference] : preferenceKeys;
  return { momentKey: option.moment, momentNeutral: false, occasionKey: null, preferenceKeys: prefs };
}

/** "I'm not sure yet": the neutral Zomaar stand-in (same as the Voor jou shortcut), so the match does not narrow on an occasion. */
export const KIDS_UNKNOWN_PATCH = Object.freeze({ momentKey: 'just_because', momentNeutral: true, occasionKey: null });

// The chosen recipient tile, for this browser tab only (shown as "For Mum" on the next steps). Never sent to the server.
const RECIPIENT_KEY = 'lg-kids-give-recipient';
const listeners = new Set();
export function getKidsRecipient() {
  if (typeof window === 'undefined') return null;
  try {
    const key = sessionStorage.getItem(RECIPIENT_KEY);
    return KIDS_RECIPIENTS.some((r) => r.key === key) ? key : null;
  } catch {
    return null;
  }
}
export function setKidsRecipient(key) {
  try {
    if (key) sessionStorage.setItem(RECIPIENT_KEY, key);
    else sessionStorage.removeItem(RECIPIENT_KEY);
  } catch { /* storage unavailable: the label is just not shown */ }
  listeners.forEach((fn) => fn());
}
export function subscribeKidsRecipient(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
