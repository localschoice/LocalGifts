import supabase from '../config/supabase.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { sendEmailVerificationEmail, sendPasswordResetEmail } from '../lib/email.js';
import { isLgOrigin } from '../lib/resolveFrontendUrl.js';
import { createActivity } from './activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { PASS_TYPE_LABELS } from '../constants/passes.js';
import { claimGuestGiftPurchases } from './lg.customer.service.js';
import { claimGuestReceivedGifts } from './lg.reveal.service.js';
import { resolveFrontendUrl } from '../lib/resolveFrontendUrl.js';
import { CURRENT_TERMS_VERSION } from '../constants/legal.js';

/**
 * Creates an unconfirmed Supabase Auth user, inserts a profiles row,
 * then sends a verification email via Resend API (bypasses Supabase SMTP).
 * `origin` is the calling request's `Origin` header, threaded down from the
 * controller — see resolveFrontendUrl.js for why (this backend serves both
 * LC and LG's identical /api/auth/* routes).
 *
 * Direct user bug fix: re-signing up with an email that's already
 * registered but never verified used to sometimes show "already
 * registered" instead of resending a fresh verification link. Root cause —
 * the OLD code only detected "unconfirmed, resend instead" by (a) matching
 * Supabase's own `createUser` error message text (fragile — exact wording
 * isn't a stable contract) AND (b) requiring the resend itself to succeed
 * with no error, or it silently fell through to the generic "already
 * registered" path — a transient email-send hiccup alone was enough to
 * wrongly tell a genuinely-unverified customer their email was taken.
 *
 * Fixed by checking the REAL, authoritative signal directly and first —
 * does a profiles row for this email exist, and is that Supabase user's
 * `email_confirmed_at` actually set — before ever attempting to create a
 * new user. Only a CONFIRMED existing account is treated as "already
 * registered" now; an unconfirmed one always gets a fresh link, and if the
 * resend itself fails, that failure surfaces as its own real error instead
 * of being silently reinterpreted as "already registered".
 */
export async function registerCustomer({ email, password, name, locale, termsAcceptedAt }, origin) {
  const { data: existingProfile, error: existingProfileErr } = await supabaseAdmin
    .from('profiles')
    .select('id, name, locale')
    .eq('email', email)
    .maybeSingle();
  if (existingProfileErr) throw existingProfileErr;

  if (existingProfile) {
    const { data: { user: existingUser }, error: getUserErr } = await supabaseAdmin.auth.admin.getUserById(existingProfile.id);
    if (getUserErr) throw getUserErr;

    if (existingUser?.email_confirmed_at) {
      // Genuinely already registered AND verified — the real "already
      // exists" case, per the user's own explicit requirement.
      const err = new Error('Email already registered');
      err.code = 'email_already_confirmed';
      throw err;
    }

    if (existingUser) {
      // Unconfirmed — always resend a fresh link, never treat this as
      // "already registered". A genuine send failure here throws for real
      // (caught by the controller as a 500, not silently downgraded to a
      // false "already registered" 409) so it's visible and retryable
      // rather than confusing the customer about why signup won't work.
      await sendVerificationEmail(email, existingProfile.name, origin, existingProfile.locale);
      const err = new Error('Email already registered but unconfirmed — verification email resent');
      err.code = 'unconfirmed_resent';
      throw err;
    }
    // existingProfile with no matching auth user is a genuine data
    // inconsistency (should be impossible — profiles.id IS the auth
    // user's own id, inserted together) — falls through to a normal
    // createUser attempt below rather than getting stuck on it.
  }

  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: false,
    user_metadata: { name, locale },
  });

  if (error) {
    // Defense-in-depth only — the check above is now the primary, reliable
    // path. This remains for the narrow race where two signup requests for
    // the same brand-new email land concurrently (the profiles lookup
    // above ran before the other request's insert landed) — resend a link
    // rather than a raw 500 if that ever happens, same non-dead-end
    // reasoning as the primary check.
    if (error.message?.toLowerCase().includes('already been registered') || error.message?.toLowerCase().includes('already registered')) {
      const resent = await resendVerificationEmailForExistingUser(email, origin);
      if (resent) {
        const err = new Error('Email already registered but unconfirmed — verification email resent');
        err.code = 'unconfirmed_resent';
        throw err;
      }
    }
    throw error;
  }

  const userId = data.user.id;

  const { error: profileError } = await supabaseAdmin
    .from('profiles')
    .insert({ id: userId, name, email, locale, terms_accepted_at: termsAcceptedAt, terms_version: CURRENT_TERMS_VERSION });

  if (profileError) {
    await supabaseAdmin.auth.admin.deleteUser(userId);
    throw profileError;
  }

  // Real bug found live (client-reported: verification emails arriving
  // minutes late in production, sometimes after the token had already
  // expired) — this used to be "fire and forget" (not awaited) specifically
  // so a slow email send wouldn't block the registration response. That
  // reasoning doesn't hold on Vercel's serverless runtime: once the HTTP
  // response is sent, the function's container can be frozen or torn down
  // immediately — any in-flight, un-awaited promise has NO guarantee of
  // ever completing. In practice that promise only actually finished
  // sending WHENEVER (if ever) that same warm container happened to be
  // reused for a later request, which is exactly the "arrives minutes
  // late, unpredictably" symptom. Awaiting it trades a little response
  // latency (the real, measured cost: ~1-2s extra) for the email
  // genuinely being sent before this function can be frozen — the correct
  // tradeoff for something whose whole job is to arrive before its own
  // token expires. A failure here still doesn't fail the signup itself.
  try {
    await sendVerificationEmail(email, name, origin, locale);
  } catch (err) {
    console.error('[auth] Failed to send verification email:', err.message);
  }

  createActivity({
    customerId: userId,
    type:       ACTIVITY_TYPE.ACCOUNT_CREATED,
    title:      'Account created',
    description: `Welcome, ${name}`,
  });

  return { id: userId, name, email, locale };
}

/**
 * Generates a Supabase signup confirmation token and emails a link WE build
 * (not Supabase's own `action_link`) via Resend API.
 *
 * 2026-09-07, direct user fix, after real live debugging: `action_link` is a
 * Supabase-HOSTED URL (`.../auth/v1/verify?...&redirect_to=...`) — clicking
 * it makes Supabase itself verify the token server-side and then 302-redirect
 * the browser to `redirect_to`, but ONLY if that exact URL is on the
 * project's Redirect URLs allow-list; otherwise Supabase silently substitutes
 * its own Site URL instead. Tried routing that redirect through our own
 * backend (an `/api/auth/redirect` hop) first — still hit the same allow-
 * list wall, since it's just as much "some URL Supabase must be told to
 * trust" as the frontend URL was, and got genuinely confusing to keep in
 * sync (see git history for that attempt).
 *
 * This is the actual fix: use `generateLink`'s `hashed_token` (a real,
 * single-use OTP-style token, NOT the `action_link` URL it also returns) to
 * build our OWN link straight to our OWN frontend route
 * (`${FRONTEND_URL}/auth/verified?token_hash=...&type=signup`) — Supabase is
 * never asked to redirect anywhere for this flow. That page then calls
 * `supabase.auth.verifyOtp({ token_hash, type: 'signup' })` directly
 * (client-side, standard public API, no special permission needed), which
 * confirms the email over a plain API call and returns a session — no
 * redirect, no Site URL, no allow-list entry required for this flow at all.
 *
 * `origin` (the calling request's `Origin` header) picks WHICH frontend gets
 * linked to — this backend serves both LC and LG's identical
 * `/api/auth/register` etc. routes (see resolveFrontendUrl.js).
 */
export async function sendVerificationEmail(email, name, origin, locale) {
  const frontendUrl = resolveFrontendUrl(origin);

  const { data, error } = await supabaseAdmin.auth.admin.generateLink({
    type: 'signup',
    email,
  });

  if (error) throw error;

  const verificationLink = `${frontendUrl}/auth/verified?token_hash=${data.properties.hashed_token}&type=signup`;

  // A self-registered business gets W05's business wording. Read here so registration and every resend path agree.
  const { data: partnerRow } = await supabaseAdmin.from('partners').select('id').eq('email', email).limit(1).maybeSingle();

  await sendEmailVerificationEmail({
    to: email,
    name,
    verificationLink,
    // A LocalGifts sign-up / business registration gets the LocalGifts-branded email, never Locals Choice.
    brand: isLgOrigin(origin) ? 'lg' : 'lc',
    audience: partnerRow ? 'business' : 'customer',
    // Client doc "LG - Review" point 4 — the account's real chosen
    // language, threaded through from whichever call site actually knows
    // it (a fresh registration's own `locale` param, or an existing
    // profile's stored `profiles.locale` on a resend) instead of always
    // hardcoding English.
    locale,
  });
}

/**
 * Looks up an existing profile/auth user by email and, if their account is not
 * yet confirmed, resends the verification email. Returns true if an email was
 * sent, false if there was nothing to resend (no such user, or already confirmed).
 * Never throws — callers treat this as best-effort.
 */
async function resendVerificationEmailForExistingUser(email, origin) {
  try {
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id, name, locale')
      .eq('email', email)
      .maybeSingle();

    if (!profile) return false;

    const { data: { user }, error } = await supabaseAdmin.auth.admin.getUserById(profile.id);
    if (error || !user || user.email_confirmed_at) return false;

    await sendVerificationEmail(email, profile.name, origin, profile.locale);
    return true;
  } catch (err) {
    console.error('[auth] resendVerificationEmailForExistingUser error:', err.message);
    return false;
  }
}

/**
 * Public resend-verification entry point, used by the "didn't get the email /
 * link expired" flow. Always resolves without throwing so the controller can
 * return a generic response regardless of whether the email exists — this
 * avoids leaking which emails are registered.
 */
export async function resendVerificationEmail(email, origin) {
  return resendVerificationEmailForExistingUser(email, origin);
}

/**
 * Signs in with Supabase Auth. Returns the full session object which includes
 * access_token (1h), refresh_token (long-lived), and expires_in (seconds).
 */
export async function loginCustomer({ email, password }) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

/**
 * Uses a refresh token to obtain a new session.
 * Called by the auth middleware when the access token has expired.
 */
export async function refreshCustomerSession(refreshToken) {
  const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
  if (error) throw error;
  return data.session;
}

/**
 * Validates an access token against Supabase Auth.
 * Returns the user object or null on failure.
 */
export async function getAuthUser(accessToken) {
  const { data: { user }, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !user) return null;
  return user;
}

/**
 * Generates a password-reset token via Supabase Admin and emails a link WE
 * build (not Supabase's own `action_link`) via Resend. Same reasoning as
 * sendVerificationEmail() above — the link points straight at our own
 * `{FRONTEND_URL}/reset-password?token_hash=...&type=recovery`, never at a
 * Supabase-hosted redirect. The reset page calls
 * `supabase.auth.verifyOtp({ token_hash, type: 'recovery' })` client-side to
 * get a real session, then passes its `access_token` into the EXISTING
 * `POST /api/auth/reset-password` flow below — `updatePassword()` doesn't
 * change at all, only how the access_token reaches the browser does.
 *
 * `origin` picks WHICH frontend gets linked to — see resolveFrontendUrl.js.
 */
export async function sendPasswordReset(email, origin) {
  const frontendUrl = resolveFrontendUrl(origin);

  // Look up the user's name + locale for the email template. `profiles.locale`
  // is shared identically by customer and business owner accounts (both
  // write the account's real chosen locale here at registration — see
  // registerCustomer/registerBusiness), so this one lookup covers both.
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('name, locale')
    .eq('email', email)
    .maybeSingle();

  const { data, error } = await supabaseAdmin.auth.admin.generateLink({
    type: 'recovery',
    email,
  });

  if (error) throw error;

  const localeParam = profile?.locale ? `&locale=${profile.locale}` : '';
  const resetLink = `${frontendUrl}/reset-password?token_hash=${data.properties.hashed_token}&type=recovery${localeParam}`;

  await sendPasswordResetEmail({
    to: email,
    name: profile?.name ?? 'there',
    resetLink,
    brand: isLgOrigin(origin) ? 'lg' : 'lc',
    locale: profile?.locale,
  });
}

/**
 * Updates the password for the user identified by a recovery access_token.
 * The token comes from the URL hash after the user clicks the reset email link.
 */
// A blocked (banned) account can never finish a reset or sign in. Say so clearly
// instead of the generic "invalid or expired token" that sent people in circles.
const isBannedError = (err) => err?.code === 'user_banned' || /banned/i.test(err?.message ?? '');
function accountDisabledError() {
  const e = new Error('This account has been disabled');
  e.code = 'account_disabled';
  return e;
}

export async function updatePassword(accessToken, newPassword) {
  const { data: { user }, error: getUserError } = await supabaseAdmin.auth.getUser(accessToken);
  if (isBannedError(getUserError)) throw accountDisabledError();
  if (getUserError || !user) throw new Error('Invalid or expired token');

  const { error } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
    password: newPassword,
  });
  if (error) throw error;

  createActivity({
    customerId: user.id,
    type:       ACTIVITY_TYPE.PASSWORD_UPDATED,
    title:      'Password updated',
  });
}

/**
 * Updates the password for the user identified by a hashed_token / OTP.
 * Verified and updated atomically by the backend to avoid client-side
 * prefetch/scanner burn (e.g. Outlook SafeLinks, Gmail link preview).
 */
export async function updatePasswordWithTokenHash(tokenHash, newPassword) {
  const { data, error: verifyError } = await supabaseAdmin.auth.verifyOtp({
    token_hash: tokenHash,
    type: 'recovery',
  });
  if (isBannedError(verifyError)) throw accountDisabledError();
  if (verifyError || !data?.user) throw new Error('Invalid or expired token');

  const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(data.user.id, {
    password: newPassword,
  });
  if (updateError) throw updateError;

  createActivity({
    customerId: data.user.id,
    type:       ACTIVITY_TYPE.PASSWORD_UPDATED,
    title:      'Password updated',
  });
}


/**
 * Validates a Google OAuth session (access_token from frontend hash) and ensures
 * a profiles row exists. Called after the frontend completes the OAuth flow.
 */
export async function handleGoogleSession(accessToken, refreshToken, { locale } = {}) {
  const { data: { user }, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !user) throw new Error('Invalid or expired token');

  console.log(`[google] Token validated for user: ${user.email}`);

  const { data: existing } = await supabaseAdmin
    .from('profiles')
    .select('id, terms_accepted_at')
    .eq('id', user.id)
    .maybeSingle();
  const isNew = !existing;

  if (!existing) {
    const name = user.user_metadata?.full_name || user.user_metadata?.name || user.email.split('@')[0];
    console.log(`[google] New Google user — creating profile for ${user.email} (id: ${user.id})`);

    await supabaseAdmin.from('profiles').insert({
      id: user.id,
      name,
      email: user.email,
      locale: ['en', 'nl'].includes(locale) ? locale : 'en', // the language the person was using, not always English
    });

    console.log(`[google] Profile created for ${user.email}`);
    claimGuestPasses(user.id, user.email);
    claimGuestGiftPurchases(user.id, user.email); // TASK 20, AUTH-01 — same trigger point as claimGuestPasses
    claimGuestReceivedGifts(user.id, user.email); // pre-launch QA point 21 — recipient-side equivalent

    createActivity({
      customerId: user.id,
      type:       ACTIVITY_TYPE.ACCOUNT_CREATED,
      title:      'Account created',
      description: `Welcome, ${name}`,
    });
  } else {
    console.log(`[google] Returning Google user: ${user.email}`);
    // A returning Google sign-in is functionally a "login" for AUTH-01
    // purposes — same reasoning as controllers/customer.auth.controller.js's
    // login() (see that call site's own comment for the full rationale).
    claimGuestGiftPurchases(user.id, user.email);
    claimGuestReceivedGifts(user.id, user.email);
  }

  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: 3600,
    isNew,
    needsTerms: isNew || !existing?.terms_accepted_at,
  };
}

/**
 * Does this signed-in account still have to accept the Terms? Only accounts that signed in with Google are asked
 * (the email sign-up form already collects the consent, and older email accounts predate it).
 */
export async function getGoogleTermsStatus(customerId) {
  const [{ data: profile }, { data: authData }] = await Promise.all([
    supabaseAdmin.from('profiles').select('terms_accepted_at').eq('id', customerId).maybeSingle(),
    supabaseAdmin.auth.admin.getUserById(customerId),
  ]);
  const providers = authData?.user?.app_metadata?.providers ?? [];
  const isGoogle = providers.includes('google');
  return { is_google: isGoogle, needs_terms: isGoogle && !profile?.terms_accepted_at };
}

/**
 * Finishes a Google sign-up: the person confirms their language and accepts the Terms and Privacy Policy
 * (the email sign-up form collects the same two things). Records the acceptance and its version.
 */
export async function completeGoogleSignUp(customerId, { locale, termsAccepted }) {
  if (termsAccepted !== true) {
    const err = new Error('You must accept the Terms and Privacy Policy');
    err.status = 400;
    throw err;
  }
  const update = { terms_accepted_at: new Date().toISOString(), terms_version: CURRENT_TERMS_VERSION };
  if (['en', 'nl'].includes(locale)) update.locale = locale;
  const { error } = await supabaseAdmin.from('profiles').update(update).eq('id', customerId);
  if (error) throw error;
  return { locale: update.locale ?? null };
}

/**
 * Links any guest passes purchased under this email to the newly registered customer.
 * Runs fire-and-forget — errors are logged but never bubble up.
 */
export async function claimGuestPasses(customerId, email) {
  try {
    const { data: payments, error: paymentsErr } = await supabaseAdmin
      .from('payments')
      .select('pass_id')
      .eq('customer_email', email)
      .eq('status', 'paid')
      .not('pass_id', 'is', null);

    if (paymentsErr) throw paymentsErr;
    if (!payments?.length) return;

    const passUuids = payments.map((p) => p.pass_id);

    const { data: linked, error: updateErr } = await supabaseAdmin
      .from('passes')
      .update({ customer_id: customerId })
      .in('id', passUuids)
      .is('customer_id', null)
      .select('id, pass_type');

    if (updateErr) throw updateErr;

    console.log(`[auth] Claimed ${passUuids.length} guest pass(es) for customer ${customerId}`);

    await supabaseAdmin
      .from('payments')
      .update({ customer_id: customerId })
      .eq('customer_email', email)
      .eq('status', 'paid')
      .is('customer_id', null);

    for (const pass of linked ?? []) {
      const label = PASS_TYPE_LABELS[pass.pass_type] ?? pass.pass_type;
      createActivity({
        customerId,
        type:        ACTIVITY_TYPE.PASS_PURCHASED,
        title:       'Pass purchased',
        description: label,
        metadata:    { pass_id: pass.id, pass_type: pass.pass_type },
      });
    }
  } catch (err) {
    console.error('[auth] claimGuestPasses error (silent):', err.message);
  }
}
