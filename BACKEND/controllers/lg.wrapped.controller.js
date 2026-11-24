/**
 * controllers/lg.wrapped.controller.js
 *
 * Gift Wrapped (#52, Master V2) - public endpoints (guest checkout is allowed, the intent id is the capability, like the rest of
 * the checkout):
 *   GET /api/lg/wrapped/vibes?wish=<goal_wish system key>&locale=nl|en
 *         the vibes a buyer may choose for this Wish in this language: only vibes with an approved, ACTIVE, complete story. Without a
 *         Wish: just the public vibe labels and the limits.
 *   GET /api/lg/checkout/intent/:intent_id/wrapped              the current story version (what Preview shows)
 *   PUT /api/lg/checkout/intent/:intent_id/wrapped              save the choices (Wish, vibe, Together, sender name): the server picks the
 *         story from the library and builds the snapshot. `another_story: true` + `exclude_story_numbers` = "Another Story".
 */
import { WRAPPED_NAME_MAX, WRAPPED_MESSAGE_MAX, WRAPPED_VIDEO_MAX_SECONDS, WRAPPED_VIDEO_MAX_BYTES } from '../constants/wrapped.js';
import { getCurrentStory, saveStoryDraft, getWrappedOptions } from '../services/wrapped.story.service.js';
import { listAvailableVibes, listPublicVibes, normLocale, countEligibleStories } from '../services/wrapped.stories.service.js';
import { isWrappedEnabled } from '../constants/localgifts.js';
import { withPlayableVideo, getPlaybackUrl } from '../services/wrapped.video.service.js';
import supabaseAdmin from '../config/supabaseAdmin.js';

const serializeStory = async (story) => (story ? withPlayableVideo({ id: story.id, version: story.version, content_hash: story.content_hash, ...story.snapshot }) : null);

const limits = { name_max: WRAPPED_NAME_MAX, message_max: WRAPPED_MESSAGE_MAX, video_max_seconds: WRAPPED_VIDEO_MAX_SECONDS, video_max_bytes: WRAPPED_VIDEO_MAX_BYTES };

export async function getVibes(req, res) {
  try {
    const locale = normLocale(req.query.locale);
    const wishKey = req.query.wish || undefined;
    const [all, available] = await Promise.all([listPublicVibes(), wishKey ? listAvailableVibes({ wishKey, locale }) : Promise.resolve({ wish: null, vibes: [] })]);
    return res.status(200).json({
      enabled: isWrappedEnabled(),
      locale,
      wish: available.wish ? { system_key: available.wish.system_key, label_nl: available.wish.label_nl, label_en: available.wish.label_en } : null,
      // every public vibe, for labels; `vibes` is the subset a buyer may choose for THIS Wish in THIS language
      all_vibes: all.map((v) => ({ key: v.key, label_nl: v.label_nl, label_en: v.label_en })),
      vibes: available.vibes,
      limits,
    });
  } catch (err) {
    console.error('[lg.wrapped] getVibes error:', err);
    return res.status(500).json({ error: 'Could not load the vibes' });
  }
}

export async function getWrappedStory(req, res) {
  try {
    const [story, options] = await Promise.all([getCurrentStory(req.params.intent_id), getWrappedOptions(req.params.intent_id)]);
    if (!options) return res.status(404).json({ error: 'not_found' });
    const snap = story?.snapshot;
    const eligible = snap?.story ? await countEligibleStories({ wishKey: snap.wish_key, vibeKey: snap.vibe_key, locale: options.locale }) : null;
    return res.status(200).json({ story: await serializeStory(story), options, story_meta: { eligible_count: eligible, can_pick_another: eligible != null && eligible >= 2 } });
  } catch (err) {
    console.error('[lg.wrapped] getWrappedStory error:', err);
    return res.status(500).json({ error: 'Could not load the story' });
  }
}

export async function putWrappedStory(req, res) {
  try {
    const b = req.body ?? {};
    const result = await saveStoryDraft(req.params.intent_id, {
      senderName: b.sender_name,
      wishKey: b.wish_key || undefined,
      vibeKey: b.vibe_key || undefined,
      anotherStory: !!b.another_story,
      exclude: Array.isArray(b.exclude_story_numbers) ? b.exclude_story_numbers.map(Number).filter(Number.isFinite) : [],
      together: !!b.together,
      togetherTermsAccepted: !!b.together_terms_accepted,
    });
    if (result.error) return res.status(result.error.status).json({ error: result.error.code, message: result.error.message });
    const eligible = result.meta?.eligible_count ?? null;
    return res.status(200).json({
      story: await serializeStory(result.story),
      created: result.created,
      story_meta: { eligible_count: eligible, can_pick_another: eligible != null && eligible >= 2 },
      options: await getWrappedOptions(req.params.intent_id),
    });
  } catch (err) {
    console.error('[lg.wrapped] putWrappedStory error:', err);
    return res.status(500).json({ error: 'Could not save the story' });
  }
}

/**
 * GET /api/lg/checkout/intent/:intent_id/video-playback - the buyer's own video, as a fresh time-limited signed link (the video bucket is
 * private). The intent id is the capability, like the rest of the checkout; only the video attached to THAT intent is ever returned.
 */
export async function getIntentVideoPlayback(req, res) {
  try {
    const { data, error } = await supabaseAdmin.from('lg_checkout_intents').select('video_message_url').eq('id', req.params.intent_id).maybeSingle();
    if (error) throw error;
    if (!data?.video_message_url) return res.status(404).json({ error: 'no_video' });
    return res.status(200).json({ playback_url: await getPlaybackUrl(data.video_message_url) });
  } catch (err) {
    console.error('[lg.wrapped] getIntentVideoPlayback error:', err);
    return res.status(500).json({ error: 'Could not load the video' });
  }
}
