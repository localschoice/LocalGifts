/**
 * constants/wrapped.js
 *
 * Gift Wrapped (#52, Master V2 + client answers of 19 Oct 2026) - the fixed rules of the Wrapped experience. The nine public vibes and
 * the editorial stories are DATA (tables `wrapped_vibes`, `wrapped_story_templates`, ... migration 187), not constants: only the
 * limits and the slide contract live here.
 */

/** Snapshot layout version. 'wrapped-2.0.0' snapshots (the first build: hook, emotion, buildup, reveal ...) stay valid and keep rendering as sold. */
export const WRAPPED_TEMPLATE_VERSION = 'wrapped-3.0.0';
export const WRAPPED_LEGACY_TEMPLATE_VERSION = 'wrapped-2.0.0';

// Personalisation limits.
export const WRAPPED_NAME_MAX = 50;
export const WRAPPED_MESSAGE_MAX = 280;

// Video limits: one video, upload only, always the LAST slide.
export const WRAPPED_VIDEO_MAX_SECONDS = 30;
// 50 MB: the Supabase project's own storage cap (Free plan). The brief says 100 MB; raise this, the copy and the project's global file-size limit together after upgrading.
export const WRAPPED_VIDEO_MAX_MB = 50;
export const WRAPPED_VIDEO_MAX_BYTES = WRAPPED_VIDEO_MAX_MB * 1024 * 1024;
// LocalGifts 1.0 section 7: MP4 / MOV are the accepted input formats (WebM does not play on every phone).
export const WRAPPED_VIDEO_MIME_TYPES = ['video/mp4', 'video/quicktime'];
export const WRAPPED_VIDEO_MAX_UPLOADS_PER_DAY = 12; // upload links one intent / customer may request per day (replacing a video is fine, endless uploads are not)
export const WRAPPED_VIDEO_ERROR = {
  TOO_LONG: 'video_too_long',
  TOO_LARGE: 'video_too_large',
  UNSUPPORTED: 'video_unsupported',
  UNREADABLE: 'video_unreadable',
  CODEC: 'video_codec_unsupported', // HEVC / H.265 and other codecs that do not play in every browser
  NOT_ALLOWED: 'video_upload_not_allowed',
  TOO_MANY: 'video_too_many_uploads',
  NOT_VALIDATED: 'video_not_validated',
};

export const WRAPPED_MODE = { STANDARD: 'standard', TOGETHER: 'together' };

/**
 * The slide contract (Master V2 section 4): Hook, Story, Twist, Gift Reveal (ALWAYS slide 4), then the optional Together slide, then the
 * optional Video, which is ALWAYS the final slide (slide 5 without Together, slide 6 with Together).
 */
export function buildSlides({ together = false, video = false } = {}) {
  return ['hook', 'story', 'twist', 'reveal', ...(together ? ['together'] : []), ...(video ? ['video'] : [])];
}

/** Story fields an editor writes, per language. `togetherText` is optional; the other four are required for an approved/active story. */
export const STORY_TEXT_FIELDS = ['hook', 'story', 'twist', 'reveal_lead', 'together_text'];
export const STORY_REQUIRED_FIELDS = ['hook', 'story', 'twist', 'reveal_lead'];
export const STORY_TEXT_MAX = { hook: 200, story: 1200, twist: 600, reveal_lead: 200, together_text: 600 };

export const STORY_STATUS = { DRAFT: 'draft', APPROVED: 'approved', ACTIVE: 'active' };
export const STORY_LOCALES = ['nl', 'en'];

/** Test stories (staging samples) use story numbers from here upwards, so they can never collide with the official numbers. */
export const TEST_STORY_NUMBER_START = 900001;

/**
 * Test stories are served ONLY where this is explicitly switched on (local / staging). It is never set on production, so a story
 * flagged `is_test` can never reach a real customer.
 */
export const allowTestStories = () => process.env.WRAPPED_ALLOW_TEST_STORIES === 'true';
