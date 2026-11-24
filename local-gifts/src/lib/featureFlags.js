/**
 * Review #8 (LG Card offline) - LG Card is hidden from every consumer and business surface for now.
 * All of its code and data are kept; set NEXT_PUBLIC_LG_CARD_ENABLED=true (and LG_CARD_ENABLED=true on
 * the backend) to bring it back. While off there is no "coming soon" and no entry point anywhere.
 */
export const LG_CARD_ENABLED = process.env.NEXT_PUBLIC_LG_CARD_ENABLED === 'true';

// #52 Gift Wrapped 2.0: the Classic/Wrapped card choice at checkout. Off until Wrapped ships (the server refuses Wrapped too).
export const LG_WRAPPED = process.env.NEXT_PUBLIC_LG_WRAPPED === 'true';

// Give 2.0 / GMC R2: the new Goal & Wish -> Refine -> Results journey. While off, "Help me choose" opens the old /give/recipient flow.
// The new routes (/give/wish, /give/personalise, /give/review) are always reachable directly by URL for testing.
export const GIVE3_ENABLED = process.env.NEXT_PUBLIC_GIVE3_ENABLED === 'true';
