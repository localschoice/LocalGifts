/**
 * services/wrapped.stories.service.js
 *
 * Gift Wrapped story library, buyer side (Master V2 section 3, client answers 19 Oct 2026). Which vibes a buyer can choose and which
 * story is used are decided HERE, on the server, from the story library (migration 187):
 *
 *  - A vibe is offered for a Wish only when at least one story exists that is ACTIVE (approved and switched on) and COMPLETE in the
 *    buyer's language, mapped to that Wish and that vibe. Draft or incomplete stories are never served. No language fallback.
 *  - One eligible story is picked automatically; "Another Story" rotates through the other eligible stories of the same Wish + vibe
 *    without repeating during the buyer's session (the browser sends the story numbers already seen).
 *  - Test stories (is_test) are served only where WRAPPED_ALLOW_TEST_STORIES=true (local / staging), never in production.
 *  - A story that is not eligible for the chosen Wish + vibe + language can never be used: an unrelated story is never substituted.
 */
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { STORY_STATUS, allowTestStories } from '../constants/wrapped.js';

export const normLocale = (locale) => (locale === 'en' ? 'en' : 'nl');

/** The public vibes (nine, from the database), in display order. Legacy vibes are not public. */
export async function listPublicVibes() {
  const { data, error } = await supabaseAdmin.from('wrapped_vibes').select('key, label_nl, label_en, sort_order').eq('is_public', true).order('sort_order');
  if (error) throw error;
  return data ?? [];
}

/** Labels of EVERY vibe, legacy ones included (a Gift bought with an older vibe still has to render its name). */
export async function getVibeLabels() {
  const { data, error } = await supabaseAdmin.from('wrapped_vibes').select('key, label_nl, label_en, is_public');
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((v) => [v.key, { label_nl: v.label_nl, label_en: v.label_en, is_public: v.is_public }]));
}

/** An active Wish ('goal_wish' taxonomy item) by its system key, or null. */
export async function resolveWish(wishKey) {
  if (!wishKey) return null;
  const { data, error } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('id, system_key, label_nl, label_en, active')
    .eq('group', 'goal_wish')
    .eq('system_key', wishKey)
    .maybeSingle();
  if (error) throw error;
  return data && data.active ? data : null;
}

/**
 * Every story that may be served for this Wish (optionally one vibe) in this language: active, complete, mapped to the Wish, and - unless
 * test stories are allowed - not a test story. Ordered by story number.
 */
export async function fetchEligibleStories({ wishId, locale, vibeKey }) {
  let query = supabaseAdmin
    .from('wrapped_story_contents')
    .select(
      'story_id, locale, hook, story, twist, reveal_lead, together_text, content_version, '
      + 'template:wrapped_story_templates!inner(id, story_number, internal_title, vibe_key, is_test, wishes:wrapped_story_wishes!inner(wish_id))',
    )
    .eq('locale', normLocale(locale))
    .eq('status', STORY_STATUS.ACTIVE)
    .eq('template.wishes.wish_id', wishId);
  if (vibeKey) query = query.eq('template.vibe_key', vibeKey);
  if (!allowTestStories()) query = query.eq('template.is_test', false);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? [])
    .filter((r) => r.hook && r.story && r.twist && r.reveal_lead) // belt and braces: the database also refuses an incomplete active story
    .map((r) => ({
      story_id: r.story_id,
      story_number: r.template.story_number,
      vibe_key: r.template.vibe_key,
      is_test: r.template.is_test,
      locale: r.locale,
      hook: r.hook,
      story: r.story,
      twist: r.twist,
      reveal_lead: r.reveal_lead,
      together_text: r.together_text || null,
      content_version: r.content_version,
    }))
    .sort((a, b) => a.story_number - b.story_number);
}

/**
 * The vibes a buyer is offered for this Wish in this language: only those with at least one eligible story.
 * @returns {Promise<{ wish: object|null, vibes: { key, label_nl, label_en, story_count }[] }>}
 */
export async function listAvailableVibes({ wishKey, locale }) {
  const wish = await resolveWish(wishKey);
  if (!wish) return { wish: null, vibes: [] };
  const [stories, publicVibes] = await Promise.all([fetchEligibleStories({ wishId: wish.id, locale }), listPublicVibes()]);
  const counts = new Map();
  for (const s of stories) counts.set(s.vibe_key, (counts.get(s.vibe_key) ?? 0) + 1);
  return {
    wish,
    vibes: publicVibes.filter((v) => counts.has(v.key)).map((v) => ({ key: v.key, label_nl: v.label_nl, label_en: v.label_en, story_count: counts.get(v.key) })),
  };
}

const defaultRng = (n) => crypto.randomInt(n);

/**
 * Chooses the story for a Wish + vibe + language.
 *  - First choice: one eligible story (random, not one the buyer already saw).
 *  - Same Wish + vibe as before (`currentStoryNumber` still eligible) and not asking for another: the same story stays (never silently swapped).
 *  - `another`: a different eligible story, rotating without repeating; once all were seen the rotation starts over (never the one on screen).
 * @returns {Promise<{ story: object, eligibleCount: number } | { error: 'wish_unknown' | 'no_story' }>}
 */
export async function pickStory({ wishKey, vibeKey, locale, currentStoryNumber = null, exclude = [], another = false, rng = defaultRng }) {
  const wish = await resolveWish(wishKey);
  if (!wish) return { error: 'wish_unknown' };
  const rows = await fetchEligibleStories({ wishId: wish.id, locale, vibeKey });
  if (!rows.length) return { error: 'no_story' };

  const current = currentStoryNumber != null ? rows.find((r) => r.story_number === Number(currentStoryNumber)) : null;
  if (current && !another) return { story: current, eligibleCount: rows.length };

  const seen = new Set((exclude ?? []).map(Number));
  let candidates;
  if (another && current) {
    candidates = rows.filter((r) => r.story_number !== current.story_number && !seen.has(r.story_number));
    if (!candidates.length) candidates = rows.filter((r) => r.story_number !== current.story_number); // everything was seen: start the rotation again
    if (!candidates.length) return { story: current, eligibleCount: rows.length }; // only one story exists
  } else {
    candidates = rows.filter((r) => !seen.has(r.story_number));
    if (!candidates.length) candidates = rows;
  }
  return { story: candidates[rng(candidates.length)], eligibleCount: rows.length };
}

/** The exact story (by number) if - and only if - it is eligible for this Wish + vibe + language right now. */
export async function getEligibleStory({ wishKey, vibeKey, locale, storyNumber }) {
  const wish = await resolveWish(wishKey);
  if (!wish) return null;
  const rows = await fetchEligibleStories({ wishId: wish.id, locale, vibeKey });
  return rows.find((r) => r.story_number === Number(storyNumber)) ?? null;
}

/** How many eligible stories exist for a Wish + vibe + language (drives whether "Another Story" is offered). */
export async function countEligibleStories({ wishKey, vibeKey, locale }) {
  const wish = await resolveWish(wishKey);
  if (!wish) return 0;
  return (await fetchEligibleStories({ wishId: wish.id, locale, vibeKey })).length;
}
