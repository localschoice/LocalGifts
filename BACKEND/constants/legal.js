/**
 * constants/legal.js
 *
 * Pre-launch QA fix (point 49) — a single source of truth for the current
 * Terms/Privacy version stamped onto `profiles.terms_version`/
 * `partners.terms_version` at registration (migration 155). Bump this
 * string whenever the Terms/Privacy content actually changes materially —
 * it does NOT re-prompt existing users automatically (no such flow exists
 * yet); it's the version an account agreed to AT SIGNUP, a historical
 * record, not a live enforcement gate.
 */
export const CURRENT_TERMS_VERSION = 'v1';
