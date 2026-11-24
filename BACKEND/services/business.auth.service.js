/**
 * services/business.auth.service.js
 *
 * Partner "set password" flow — completes a partner_invites token by
 * either linking to an existing Supabase Auth identity (if this email
 * already has a customer account) or creating a new one, then grants
 * the 'partner' role and activates the partners row.
 */

import crypto from 'crypto';
import { nanoid } from 'nanoid';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { assertEmailNotLinkedToAnotherPartner } from './business.team.service.js';
import { generateUniqueSlug } from './admin.locations.service.js';
import { sendVerificationEmail } from './customer.auth.service.js';
import { LG_CANONICAL_ORIGIN } from '../lib/resolveFrontendUrl.js';
import { resolveNearestCityId } from './cityResolver.service.js';
import { CURRENT_TERMS_VERSION } from '../constants/legal.js';

/**
 * @param {{ token: string, password: string }} opts
 * @throws {Error} code 'INVALID_OR_EXPIRED' when the token doesn't resolve
 */
export async function acceptPartnerInvite({ token, password }) {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  const { data: invite, error: inviteError } = await supabaseAdmin
    .from('partner_invites')
    .select('id, partner_id, expires_at, used_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (inviteError) throw inviteError;

  if (!invite || invite.used_at || new Date(invite.expires_at) < new Date()) {
    const err = new Error('Invite token is invalid or expired');
    err.code = 'INVALID_OR_EXPIRED';
    throw err;
  }

  const { data: partner, error: partnerError } = await supabaseAdmin
    .from('partners')
    .select('id, name, email, locale')
    .eq('id', invite.partner_id)
    .maybeSingle();

  if (partnerError) throw partnerError;
  if (!partner) {
    const err = new Error('Partner not found');
    err.code = 'INVALID_OR_EXPIRED';
    throw err;
  }

  // Closes the invite→accept race and rejects an owner invite for an email
  // already linked to another business (as Owner or as a team member) —
  // requirePartnerAuth can only resolve one partnerId per profile.
  await assertEmailNotLinkedToAnotherPartner(partner.email, { excludePartnerId: partner.id });

  const { data: existingProfile, error: profileLookupError } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('email', partner.email)
    .maybeSingle();

  if (profileLookupError) throw profileLookupError;

  let profileId;

  if (existingProfile) {
    // Already a customer account — just update the password, same identity.
    const { error } = await supabaseAdmin.auth.admin.updateUserById(existingProfile.id, { password });
    if (error) throw error;
    profileId = existingProfile.id;
  } else {
    // No account under this email yet — create one, confirmed immediately
    // since the invite link itself is the verification step.
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: partner.email,
      password,
      email_confirm: true,
      user_metadata: { name: partner.name },
    });
    if (error) throw error;
    profileId = data.user.id;

    const { error: insertError } = await supabaseAdmin
      .from('profiles')
      .insert({ id: profileId, name: partner.name, email: partner.email, locale: partner.locale === 'nl' ? 'nl' : 'en' });

    if (insertError) {
      await supabaseAdmin.auth.admin.deleteUser(profileId);
      throw insertError;
    }
  }

  const { error: roleError } = await supabaseAdmin
    .from('profile_roles')
    .upsert({ profile_id: profileId, role: 'partner' }, { onConflict: 'profile_id,role' });

  if (roleError) throw roleError;

  const { error: partnerUpdateError } = await supabaseAdmin
    .from('partners')
    .update({ profile_id: profileId, status: 'active' })
    .eq('id', partner.id);

  if (partnerUpdateError) throw partnerUpdateError;

  const { error: markUsedError } = await supabaseAdmin
    .from('partner_invites')
    .update({ used_at: new Date().toISOString() })
    .eq('id', invite.id);

  if (markUsedError) throw markUsedError;

  return { partnerId: partner.id, profileId };
}

/**
 * TASK 35 (Phase 8, Merchant Self-Registration) — the ONE legitimate
 * unauthenticated entry point into partner-space: a business creates its
 * own account, with NO admin invite. Called from the reworked `/sign-up`
 * page's step 2b business form (local-gifts) via `POST /api/business/register`.
 *
 * Real, deliberate differences from `acceptPartnerInvite` above:
 *   - No pre-existing `partners` row to update — this INSERTS one fresh,
 *     at `onboarding_status: 'draft'` (migration 136's own default is
 *     'live', for every EXISTING admin-invited partner — only this path
 *     ever creates a 'draft' row).
 *   - Email verification, NOT `email_confirm: true` — unlike an invite
 *     link (which itself proves the invited email address is real,
 *     since only the recipient could have clicked it), self-registration
 *     has proven nothing about the registrant's email yet. Goes through
 *     the exact same real verification path `customer.auth.service.js`'s
 *     own `registerCustomer` uses (`email_confirm: false` +
 *     `sendVerificationEmail`, reused directly here, not reinvented) —
 *     stated explicitly per the brief's own request to call this decision
 *     out.
 *   - `referral_code`/`dashboard_token` generated the exact same way
 *     `admin.partners.service.js:createPartner` already does (reused, not
 *     reinvented) — a self-registered business still needs both for the
 *     existing referral-link and dashboard-token-based features that read
 *     them unconditionally elsewhere in this codebase.
 *   - The new `locations` row is `active: false` — not discoverable until
 *     the business reaches `LIVE` (TASK 38's job to flip, not this one's).
 *   - `slug` generated via the same `generateUniqueSlug()` admin locations
 *     already use (reused, not reinvented) — collision-checked against
 *     real existing location slugs.
 *   - `description_nl`/`description_en` are NOT NULL on `locations`
 *     (confirmed directly against migration 003 — never relaxed by any
 *     later migration) but this lightweight signup form deliberately only
 *     collects name/category/address/phone, not bilingual descriptions —
 *     inserted as empty strings, to be filled in during the Part C
 *     "complete your profile" step (via the EXISTING
 *     `PATCH /business/locations/:id/profile` endpoint) before
 *     `POST /business/onboarding/submit` will accept a submission (see
 *     `business.onboarding.service.js:submitForReview`'s own completeness
 *     check).
 *
 * @param {{ ownerName: string, email: string, password: string, businessName: string, address?: string, phone?: string, lat?: number, lng?: number, locale?: 'nl'|'en' }} opts
 * @returns {Promise<{ profileId: string, partnerId: string, locationId: string, email: string }>}
 */
export async function registerBusiness({ ownerName, email, password, businessName, address, phone, lat, lng, termsAcceptedAt, locale, googlePlaceId }) {
  const normalizedEmail = email.trim().toLowerCase();
  // Client doc "LG - Review" point 4 — the account's real primary language,
  // picked at sign-up (see business.auth.controller.js's own validation).
  // Previously hardcoded to 'en' regardless of what was picked — there was
  // nowhere to pick it either, since no locale selector existed in the
  // business sign-up UI and this param didn't exist at all.
  const resolvedLocale = locale === 'nl' ? 'nl' : 'en';

  // Direct user bug fix (2026-09-15, live production report — an E2E test
  // sweep found this exact scenario still 409ing instead of resending):
  // this check used to run AFTER `assertEmailNotLinkedToAnotherPartner`
  // below, which meant it was genuinely unreachable dead code for a SECOND
  // registration attempt — the FIRST attempt already creates the `partners`
  // row that guard checks for, so every re-registration tripped that
  // "already linked" 409 before ever getting here, regardless of whether
  // the account was actually confirmed. Moved first so an unverified
  // self-registration always gets the resend treatment, matching
  // customer.auth.service.js:registerCustomer's own real fix (this
  // function's own comment already claimed that parity — it just never
  // actually held, since the ordering bug made this branch unreachable).
  // Checked directly against `email_confirmed_at` rather than depending on
  // Supabase's own error message text. Only an email that's a genuinely
  // UNVERIFIED SELF-REGISTRATION gets the resend treatment — a confirmed
  // account under this same email still falls through to the real
  // "already linked"/"already registered" errors below, since resending a
  // signup-verification link would be meaningless for an account that
  // already has one.
  const { data: existingProfile, error: existingProfileErr } = await supabaseAdmin
    .from('profiles')
    .select('id, name, locale')
    .eq('email', normalizedEmail)
    .maybeSingle();
  if (existingProfileErr) throw existingProfileErr;

  if (existingProfile) {
    const { data: { user: existingUser }, error: getUserErr } = await supabaseAdmin.auth.admin.getUserById(existingProfile.id);
    if (getUserErr) throw getUserErr;

    if (existingUser && !existingUser.email_confirmed_at) {
      await sendVerificationEmail(normalizedEmail, existingProfile.name, LG_CANONICAL_ORIGIN, existingProfile.locale);
      const err = new Error('Email already registered but unconfirmed — verification email resent');
      err.code = 'unconfirmed_resent';
      throw err;
    }
    // Confirmed (or a data inconsistency with no matching auth user) —
    // falls through to the real linked-partner/createUser checks below,
    // which throw their own real "already registered" errors for that case.
  }

  // Same real guard acceptPartnerInvite uses — rejects an email already an
  // Owner or active/invited team member anywhere. No `excludePartnerId`:
  // this is always a brand-new registration, nothing to exclude yet.
  await assertEmailNotLinkedToAnotherPartner(normalizedEmail);

  // Supabase Auth itself enforces global email uniqueness across
  // customer/partner identities (one shared auth.users table, TASK 24's
  // own unified-identity model) — createUser below throws if this email
  // already has ANY account, customer or business.
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email: normalizedEmail,
    password,
    email_confirm: false,
    user_metadata: { name: ownerName },
  });
  if (authError) throw authError;

  const profileId = authData.user.id;

  const { error: profileError } = await supabaseAdmin
    .from('profiles')
    .insert({ id: profileId, name: ownerName, email: normalizedEmail, locale: resolvedLocale, terms_accepted_at: termsAcceptedAt, terms_version: CURRENT_TERMS_VERSION });
  if (profileError) {
    await supabaseAdmin.auth.admin.deleteUser(profileId);
    throw profileError;
  }

  const referral_code = nanoid(10);
  const dashboard_token = crypto.randomBytes(32).toString('hex');

  const { data: partner, error: partnerError } = await supabaseAdmin
    .from('partners')
    .insert({
      profile_id: profileId,
      email: normalizedEmail,
      name: businessName,
      status: 'active', // a real login exists — separate from onboarding_status
      onboarding_status: 'draft',
      referral_code,
      dashboard_token,
      terms_accepted_at: termsAcceptedAt,
      terms_version: CURRENT_TERMS_VERSION,
      locale: resolvedLocale,
    })
    .select('id')
    .single();
  if (partnerError) {
    await supabaseAdmin.auth.admin.deleteUser(profileId);
    throw partnerError;
  }

  // Client doc "LG - Review" point 4 — created eagerly, matching the
  // account's chosen locale, instead of lazily on first read
  // (getOrCreatePreferences' own default is 'en' regardless of what was
  // just picked here) — otherwise the very first onboarding email this
  // business receives could be in the wrong language for the brief window
  // before anything else touches this table.
  const { error: prefsError } = await supabaseAdmin
    .from('lg_notification_preferences')
    .insert({ partner_id: partner.id, locale: resolvedLocale });
  if (prefsError) console.error('[business.auth.service] registerBusiness: eager notification-preferences insert failed (non-fatal, will lazily create on first read):', prefsError.message);

  const slug = await generateUniqueSlug(businessName);

  // 2026-09-07, direct user bug fix: city_id used to just stay null for
  // every self-registered business (nothing here ever set it, and the old
  // free-text `locations.city` fallback was already dropped by migration
  // 066 — confirmed directly, no fallback column exists) — resolved from
  // the real coordinates the map picker already gives us, same nearest-
  // match helper the profile-edit page's own equivalent fix now uses too
  // (services/cityResolver.service.js), so this doesn't regress the next
  // time a business self-registers.
  const cityId = await resolveNearestCityId(lat, lng);

  const { data: location, error: locationError } = await supabaseAdmin
    .from('locations')
    .insert({
      partner_id: partner.id,
      name: businessName,
      slug,
      // No category at registration (client message LG_20 section 2): Admin chooses it per Gift during review, and
      // giftClassification.service.js fills these two from the first Gift's first category.
      category: null,
      main_category_id: null,
      city_id: cityId,
      description_nl: '',
      description_en: '',
      address: address || null,
      // Direct user request (2026-09-07) — the signup form's address field
      // is now a real Leaflet map picker (services/geocode.service.js's
      // Nominatim proxy powers the search); when the picker returned real
      // coordinates, store them in the SAME `{ lat, lng }` shape every
      // other reader of this jsonb column already expects
      // (services/lg.public.service.js:resolveReferencePoint and friends
      // — `coords.lat`/`coords.lng`, not `.lon`), so this location is
      // immediately eligible for Discover's own distance/Nearest sort —
      // no separate TASK 39 backfill needed for a self-registered
      // business specifically.
      coordinates: Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null,
      contact: phone ? { phone } : null,
      active: false, // not discoverable until LIVE (TASK 38)
      scan_token: crypto.randomBytes(32).toString('hex'),
      // Pre-launch #5 fix: `order_active`/`book_active` DEFAULT to `true` at
      // the DB column level (migration 048), meant for the admin-created-
      // location flow where `order_link`/`book_link` are collected in the
      // same form. A self-registered business never sets either, leaving
      // this row silently self-contradictory (an "active" order/book flag
      // with no link) — the real root cause of `PUT /api/admin/locations/:id`
      // rejecting even an unrelated field edit (e.g. a name correction)
      // with a confusing "Order link is required" error, found while
      // verifying that an admin can directly correct a self-registered
      // business's info. A brand-new onboarding business genuinely hasn't
      // configured either yet — explicit `false` here matches reality.
      order_active: false,
      book_active: false,
    })
    .select('id')
    .single();
  if (locationError) {
    // Roll back the whole chain — a partner with no location is a dead end.
    await supabaseAdmin.from('partners').delete().eq('id', partner.id);
    await supabaseAdmin.auth.admin.deleteUser(profileId);
    throw locationError;
  }
  // Best effort (migration 226 may not be applied yet; a missing link never blocks a registration).
  if (googlePlaceId) {
    const { error: placeErr } = await supabaseAdmin.from('locations').update({ google_place_id: googlePlaceId }).eq('id', location.id);
    if (placeErr) console.error('[registerBusiness] google_place_id not saved (non-fatal):', placeErr.message);
  }

  const { error: roleError } = await supabaseAdmin
    .from('profile_roles')
    .upsert({ profile_id: profileId, role: 'partner' }, { onConflict: 'profile_id,role' });
  if (roleError) throw roleError;

  // Real bug found live (client-reported, same root cause fixed in
  // customer.auth.service.js:registerCustomer — see its own updated
  // comment for the full writeup): "fire and forget" doesn't actually work
  // on Vercel's serverless runtime — an un-awaited promise has no
  // guarantee of completing once the HTTP response is sent, which is
  // exactly why these emails could arrive minutes late instead of never
  // sending at all. Awaiting it here too.
  //
  // Forced to LG explicitly (not derived from the request's Origin header,
  // unlike customer.auth.controller.js's callers) — business self-
  // registration only ever happens on the LG frontend, so there's no real
  // ambiguity to resolve; see resolveFrontendUrl.js's own doc comment.
  try {
    await sendVerificationEmail(normalizedEmail, ownerName, LG_CANONICAL_ORIGIN, resolvedLocale);
  } catch (err) {
    console.error('[business.auth.service] Failed to send verification email:', err.message);
  }

  return { profileId, partnerId: partner.id, locationId: location.id, email: normalizedEmail };
}
