/**
 * services/wrapped.story.service.js
 *
 * Gift Wrapped (#52, Master V2), sections 3-7 - the story snapshot. Everything the Wrapped experience shows is captured, on the server, in
 * one immutable, versioned `wrapped_stories` row:
 *
 *  - The buyer's own inputs (names, message, validated video, Wish, vibe, Together), the STORY chosen from the story library (its exact
 *    text and version, in the buyer's language) AND the Gift's verified facts (type, value, merchant, validity, conditions, participants/
 *    terms) come from the database at the moment of saving: the browser never supplies prices, HTML, story text, Gift facts or Together
 *    eligibility.
 *  - Editing before payment creates a NEW version (an UPDATE is blocked by a database trigger). Identical content keeps the same version.
 *  - Preview, the paid order and the recipient reveal all read the SAME row. At payment the story is re-checked against the current Gift
 *    facts, prices AND the story itself; if anything changed the buyer must confirm the new version first (409 wrapped_story_changed), and a
 *    story that is no longer available is never silently replaced (409 story_unavailable).
 *  - After payment the row is linked to the Gift instance once and never changes: later edits or deactivation of a story do not touch
 *    Gifts already bought. Snapshots of the first build (template_version wrapped-2.0.0) keep their own slide layout and keep rendering.
 *
 * Slide contract: hook, story, twist, reveal (ALWAYS 4th), optional together, optional video (ALWAYS last).
 */
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import {
  WRAPPED_TEMPLATE_VERSION, WRAPPED_NAME_MAX, WRAPPED_MESSAGE_MAX, WRAPPED_MODE, WRAPPED_VIDEO_ERROR, buildSlides,
} from '../constants/wrapped.js';
import { resolveGiftChargeAmountCents } from './lg.checkout.service.js';
import { getVideoAsset } from './wrapped.video.service.js';
import { pickStory, getEligibleStory, listPublicVibes, normLocale } from './wrapped.stories.service.js';

const clean = (v) => (typeof v === 'string' ? v.trim() : '');
const orNull = (v) => clean(v) || null;
const fail = (code, message, status = 400) => ({ error: { code, message, status } });

/** Stable JSON (sorted keys) so the same content always hashes the same. */
function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
  return JSON.stringify(value ?? null);
}
export const hashSnapshot = (snapshot) => crypto.createHash('sha256').update(stableStringify(snapshot)).digest('hex');

const GIFT_COLUMNS = 'id, type, title_nl, title_en, description_nl, description_en, image_url, price_cents, value_cents, is_flexible_value, enabled_value_cents, flexible_markup_cents, validity_days, end_date, offer_conditions_nl, offer_conditions_en, inclusions, together_eligible, together_verified_at, together_terms_nl, together_terms_en, location:locations(id, name, address, city:cities(name))';

async function loadGift(giftId) {
  const { data, error } = await supabaseAdmin.from('gifts').select(GIFT_COLUMNS).eq('id', giftId).maybeSingle();
  if (error) throw error;
  return data;
}

async function loadIntent(intentId) {
  const { data, error } = await supabaseAdmin
    .from('lg_checkout_intents')
    .select('id, status, gift_template_id, is_gift, card_style, locale, recipient_name, sender_name, personal_message, video_message_url, selected_value_cents, amount_cents, service_fee_cents, video_fee_cents, wrapped_story_id')
    .eq('id', intentId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Together is available for a Gift only when the business said "yes" AND a LocalGifts Admin verified it. Unknown or "no" = unavailable. */
export const isTogetherAvailableForGift = (gift) => gift?.together_eligible === 'yes' && !!gift?.together_verified_at;

const STORY_ERRORS = {
  wish_unknown: 'Please choose a Wish for this gift.',
  no_story: 'There is no story available for this Wish and vibe in your language. Please choose another vibe.',
};

/**
 * Builds the snapshot from the intent, the buyer's choices and the current Gift facts. Returns { snapshot, meta } or { error }.
 * `choices`: { wishKey, vibeKey, currentStoryNumber, anotherStory, exclude, lockStoryNumber, together, togetherTermsAccepted }.
 *  - `lockStoryNumber` (used at payment time): the story must be exactly that one; if it is no longer eligible the buyer is told, nothing is substituted.
 */
export async function buildSnapshot(intent, gift, choices = {}) {
  if (!intent.is_gift) return fail('wrapped_needs_gift', 'A Wrapped Giftcard is for a gift to someone else.');

  const recipientName = orNull(intent.recipient_name);
  const senderName = orNull(intent.sender_name);
  const message = orNull(intent.personal_message);
  if (recipientName && recipientName.length > WRAPPED_NAME_MAX) return fail('name_too_long', `Names can be at most ${WRAPPED_NAME_MAX} characters.`);
  if (senderName && senderName.length > WRAPPED_NAME_MAX) return fail('name_too_long', `Names can be at most ${WRAPPED_NAME_MAX} characters.`);
  if (message && message.length > WRAPPED_MESSAGE_MAX) return fail('message_too_long', `The message can be at most ${WRAPPED_MESSAGE_MAX} characters.`);

  const locale = normLocale(intent.locale);
  const wishKey = orNull(choices.wishKey);
  const vibeKey = orNull(choices.vibeKey);
  if (!wishKey) return fail('wish_required', 'Please choose a Wish for this gift.');
  if (!vibeKey) return fail('vibe_required', 'Please choose a vibe.');

  const publicVibes = await listPublicVibes();
  if (!publicVibes.some((v) => v.key === vibeKey)) return fail('unknown_vibe', 'Unknown vibe.');

  // The story: exact (payment re-check) or picked from the library. Never an unrelated or unapproved one.
  let picked;
  if (choices.lockStoryNumber != null) {
    const exact = await getEligibleStory({ wishKey, vibeKey, locale, storyNumber: choices.lockStoryNumber });
    if (!exact) return fail('story_unavailable', 'The story you chose is no longer available. Please choose your story again.', 409);
    picked = { story: exact, eligibleCount: null };
  } else {
    picked = await pickStory({
      wishKey, vibeKey, locale,
      currentStoryNumber: choices.currentStoryNumber ?? null,
      exclude: choices.exclude ?? [],
      another: !!choices.anotherStory,
    });
    if (picked.error) return fail(picked.error === 'wish_unknown' ? 'wish_unknown' : 'story_unavailable', STORY_ERRORS[picked.error] ?? 'No story available.', picked.error === 'wish_unknown' ? 400 : 409);
  }
  const s = picked.story;

  // Together: the Gift allows it (business "yes" + Admin verified) AND the story has Together text AND the sender explicitly chose it.
  let together = { enabled: false, terms_accepted: false, terms_nl: null, terms_en: null, text: null };
  if (choices.together) {
    if (!isTogetherAvailableForGift(gift)) return fail('together_not_available', 'Together is not available for this gift.');
    if (!s.together_text) return fail('together_story_unsupported', 'This story has no Together text. Choose another story or turn Together off.');
    const hasTerms = !!(clean(gift.together_terms_nl) || clean(gift.together_terms_en));
    if (hasTerms && !choices.togetherTermsAccepted) return fail('together_terms_required', 'Please agree to the extra terms to use Together.');
    together = { enabled: true, terms_accepted: hasTerms, terms_nl: orNull(gift.together_terms_nl), terms_en: orNull(gift.together_terms_en), text: s.together_text };
  }

  let video = null;
  if (intent.video_message_url) {
    const asset = await getVideoAsset(intent.video_message_url);
    if (!asset) return fail(WRAPPED_VIDEO_ERROR.NOT_VALIDATED, 'The video has not been accepted. Upload it again or continue without a video.');
    video = { url: asset.url, duration_seconds: Number(asset.duration_seconds), mime_type: asset.mime_type };
  }

  const isFlexible = !!gift.is_flexible_value;
  const valueCents = isFlexible ? intent.selected_value_cents : gift.value_cents;
  const giftChargeCents = resolveGiftChargeAmountCents(gift, intent.selected_value_cents);
  const mode = together.enabled ? WRAPPED_MODE.TOGETHER : WRAPPED_MODE.STANDARD;

  const snapshot = {
    template_version: WRAPPED_TEMPLATE_VERSION,
    mode,
    slides: buildSlides({ together: together.enabled, video: !!video }),
    locale,
    recipient_name: recipientName,
    sender_name: senderName,
    message,
    video,
    vibe_key: vibeKey,
    wish_key: wishKey,
    // the exact story text and version that was previewed (frozen: later edits or deactivation never change a bought Gift)
    story: {
      story_number: s.story_number,
      content_version: s.content_version,
      vibe_key: s.vibe_key,
      wish_key: wishKey,
      hook: s.hook,
      story: s.story,
      twist: s.twist,
      reveal_lead: s.reveal_lead,
      together_text: s.together_text,
    },
    together,
    gift: {
      id: gift.id,
      type: gift.type,
      title_nl: gift.title_nl,
      title_en: gift.title_en,
      description_nl: gift.description_nl ?? null,
      description_en: gift.description_en ?? null,
      image_url: gift.image_url ?? null,
      value_cents: valueCents ?? null,
      validity_days: gift.validity_days ?? null,
      end_date: gift.end_date ?? null,
      conditions_nl: gift.offer_conditions_nl ?? null,
      conditions_en: gift.offer_conditions_en ?? null,
      inclusions: Array.isArray(gift.inclusions) ? gift.inclusions : [],
      merchant: { id: gift.location?.id ?? null, name: gift.location?.name ?? null, city: gift.location?.city?.name ?? null },
    },
    // for the buyer's own review only: removed from what the recipient receives (never expose payer payment data)
    prices: { gift_cents: giftChargeCents, card_fee_cents: intent.service_fee_cents ?? 0, video_fee_cents: intent.video_fee_cents ?? 0, total_cents: intent.amount_cents ?? null },
  };
  return { snapshot, meta: { eligible_count: picked.eligibleCount } };
}

const STORY_COLUMNS = 'id, version, content_hash, story_mode, vibe_key, template_version, locale, snapshot, gift_instance_id, created_at';

async function latestStory(intentId) {
  const { data, error } = await supabaseAdmin
    .from('wrapped_stories')
    .select(STORY_COLUMNS)
    .eq('checkout_intent_id', intentId)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * What the buyer may choose for THIS Gift (read from the database, never from the browser): whether Together is available (business "yes"
 * and Admin verified) and the extra terms they would have to accept.
 */
export async function getWrappedOptions(intentId) {
  const intent = await loadIntent(intentId);
  if (!intent) return null;
  const gift = await loadGift(intent.gift_template_id);
  if (!gift) return null;
  return {
    together_available: isTogetherAvailableForGift(gift),
    together_terms_nl: orNull(gift.together_terms_nl),
    together_terms_en: orNull(gift.together_terms_en),
    card_style: intent.card_style,
    sender_name: intent.sender_name ?? null,
    locale: normLocale(intent.locale),
  };
}

/** The story the intent currently points to (what Preview shows and what will be locked at payment). */
export async function getCurrentStory(intentId) {
  return latestStory(intentId);
}

/**
 * Saves the buyer's story choices: builds the snapshot on the server and, when its content changed, stores a NEW version and points the
 * intent at it. Only while the intent is still open (before payment). Returns { story, created, meta } or { error }.
 * Changing the Wish or the vibe picks a fresh story; the same Wish + vibe keeps the story already shown (unless `anotherStory`).
 */
export async function saveStoryDraft(intentId, choices = {}) {
  const intent = await loadIntent(intentId);
  if (!intent) return fail('not_found', 'Checkout not found.', 404);
  if (intent.status !== 'open') return fail('not_editable', 'This checkout can no longer be edited.', 409);
  if (intent.card_style !== 'wrapped') return fail('not_wrapped', 'This order uses the Classic Giftcard.');

  // the sender name is a Wrapped input kept on the intent next to the other personalise fields
  if (choices.senderName !== undefined) {
    const sender = orNull(choices.senderName);
    if (sender && sender.length > WRAPPED_NAME_MAX) return fail('name_too_long', `Names can be at most ${WRAPPED_NAME_MAX} characters.`);
    const { error } = await supabaseAdmin.from('lg_checkout_intents').update({ sender_name: sender }).eq('id', intentId).eq('status', 'open');
    if (error) throw error;
    intent.sender_name = sender;
  }

  const gift = await loadGift(intent.gift_template_id);
  if (!gift) return fail('gift_unavailable', 'This gift is no longer available.', 404);

  const latest = await latestStory(intentId);
  const prev = latest?.snapshot?.story;
  const sameChoice = prev && prev.wish_key === choices.wishKey && prev.vibe_key === choices.vibeKey;
  const built = await buildSnapshot(intent, gift, {
    ...choices,
    currentStoryNumber: choices.lockStoryNumber != null ? null : (sameChoice ? prev.story_number : null),
  });
  if (built.error) return built;

  const hash = hashSnapshot(built.snapshot);
  if (latest && latest.content_hash === hash) {
    if (intent.wrapped_story_id !== latest.id) await supabaseAdmin.from('lg_checkout_intents').update({ wrapped_story_id: latest.id }).eq('id', intentId);
    return { story: latest, created: false, meta: built.meta };
  }

  const version = (latest?.version ?? 0) + 1;
  const { data: story, error } = await supabaseAdmin
    .from('wrapped_stories')
    .insert({
      checkout_intent_id: intentId,
      version,
      content_hash: hash,
      template_version: built.snapshot.template_version,
      story_mode: built.snapshot.mode,
      vibe_key: built.snapshot.vibe_key,
      locale: built.snapshot.locale,
      snapshot: built.snapshot,
    })
    .select(STORY_COLUMNS)
    .single();
  if (error) throw error;
  const { error: linkError } = await supabaseAdmin.from('lg_checkout_intents').update({ wrapped_story_id: story.id }).eq('id', intentId).eq('status', 'open');
  if (linkError) throw linkError;
  return { story, created: true, meta: built.meta };
}

/**
 * Called right before payment: the story must exist, and it must still match the current Gift facts, prices and the story itself. The
 * chosen story is LOCKED: if it was edited (new version) or the Gift changed, a new version is stored and { changed: true } tells the caller
 * to ask the buyer to confirm it; if the story was deactivated the buyer is told to choose again (it is never replaced silently).
 */
export async function checkStoryBeforePayment(intent) {
  const current = intent.wrapped_story_id ? await latestStory(intent.id) : null;
  if (!current) return fail('wrapped_story_required', 'Please preview your Wrapped gift before paying.');
  const snap = current.snapshot;
  if (!snap?.story?.story_number) return fail('wrapped_story_required', 'Please choose your story again and preview it before paying.');
  const saved = await saveStoryDraft(intent.id, {
    wishKey: snap.wish_key,
    vibeKey: snap.vibe_key,
    lockStoryNumber: snap.story.story_number,
    together: !!snap.together?.enabled,
    togetherTermsAccepted: !!snap.together?.terms_accepted,
  });
  if (saved.error) return saved; // e.g. Together stopped being available / the story was deactivated: the buyer must change the story
  return saved.created ? { changed: true, story: saved.story } : { changed: false, story: saved.story };
}

/** Links the locked story to the paid Gift (once) and the Gift to the story. */
export async function attachStoryToInstance(storyId, instanceId) {
  if (!storyId) return;
  const { error } = await supabaseAdmin.from('wrapped_stories').update({ gift_instance_id: instanceId }).eq('id', storyId).is('gift_instance_id', null);
  if (error) throw error;
  const { error: instError } = await supabaseAdmin.from('gift_instances').update({ wrapped_story_id: storyId }).eq('id', instanceId);
  if (instError) throw instError;
}

/** What the RECIPIENT may see: the snapshot without anything about what the buyer paid. */
export function toRecipientStory(story) {
  if (!story) return null;
  const { prices: _prices, ...snapshot } = story.snapshot ?? {};
  return { id: story.id, version: story.version, content_hash: story.content_hash, ...snapshot };
}

export async function getStoryById(storyId) {
  if (!storyId) return null;
  const { data, error } = await supabaseAdmin.from('wrapped_stories').select(STORY_COLUMNS).eq('id', storyId).maybeSingle();
  if (error) throw error;
  return data;
}
