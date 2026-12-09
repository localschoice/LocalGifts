/**
 * services/mollieConnect.service.js
 *
 * Mollie Connect (8 Dec 2026): a business links its own Mollie account to LocalGifts (or creates one), so a Gift is paid straight to
 * the business. One connection per business (partner); its Gifts at every location use it.
 *
 * Flow: startConnect -> Mollie login / sign-up -> GET /api/business/mollie/connect/callback (handleCallback) -> tokens stored encrypted
 * -> syncConnection reads Mollie's onboarding status, picks (or creates) the website profile and switches on iDEAL / Apple Pay there.
 * A connection is "ready" once Mollie lets the business receive payments, a profile is known and iDEAL or Apple Pay is active.
 */
import crypto from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import {
  CONNECT_SCOPES, LG_GIFT_PAYMENT_METHODS, MOLLIE_AUTHORIZE_URL,
  connectClient, connectConfigured, connectSwitchActive, connectSwitchAt, connectTestmode,
  decryptSecret, encryptSecret, lgClient, legacyClient, sha256,
} from '../lib/mollieAccounts.js';

const STATE_TTL_MS = 30 * 60 * 1000;
const REFRESH_MARGIN_MS = 2 * 60 * 1000;
const CONNECTION_FIELDS = 'id, partner_id, mollie_organization_id, mollie_organization_name, profile_id, access_token_cipher, refresh_token_cipher, access_token_expires_at, scopes, testmode, status, onboarding_status, can_receive_payments, can_receive_settlements, methods_enabled, last_error, connected_at, last_synced_at, revoked_at';

const serviceError = (status, code, extra = {}) => Object.assign(new Error(code), { status, code, ...extra });
/** Migration 267 not applied yet: the feature reads as "not connected" and the switch-over cannot happen. */
const tableMissing = (error) => !!error && (['42P01', 'PGRST205', 'PGRST200', '42703'].includes(error.code) || /mollie_(connections|oauth_states)/.test(error.message ?? ''));

/** Any client works for the OAuth token endpoint (it authenticates with the app's own id + secret). */
const oauthHost = () => lgClient() ?? legacyClient;
const appCredentials = () => ({ clientId: process.env.MOLLIE_CONNECT_CLIENT_ID, clientSecret: process.env.MOLLIE_CONNECT_CLIENT_SECRET });

// ─── reads ────────────────────────────────────────────────────────────────────

export async function getConnection(partnerId) {
  const { data, error } = await supabaseAdmin.from('mollie_connections').select(CONNECTION_FIELDS).eq('partner_id', partnerId).maybeSingle();
  if (error) {
    if (tableMissing(error)) return null;
    throw error;
  }
  return data;
}

export function isReady(conn) {
  return !!conn && conn.status === 'connected' && !!conn.can_receive_payments && !!conn.profile_id
    && (conn.methods_enabled ?? []).some((m) => LG_GIFT_PAYMENT_METHODS.includes(m));
}

/** What the business app / Admin may see. Never tokens. */
export function publicView(conn) {
  const switchAt = connectSwitchAt();
  const base = {
    configured: connectConfigured(),
    create_account_available: connectConfigured() && !!process.env.LG_MOLLIE_ORG_TOKEN,
    switch_at: switchAt ? switchAt.toISOString() : null,
    switch_active: connectSwitchActive(),
    testmode: connectTestmode(),
  };
  if (!conn || conn.status === 'revoked') {
    return { ...base, state: 'not_connected', connected: false, ready: false };
  }
  const ready = isReady(conn);
  let state = 'ready';
  if (conn.status === 'error') state = 'error';
  else if (!ready) state = conn.onboarding_status === 'in-review' ? 'in_review' : (conn.onboarding_status === 'needs-data' || !conn.can_receive_payments ? 'needs_data' : 'setup_incomplete');
  return {
    ...base,
    state,
    connected: true,
    ready,
    organization_name: conn.mollie_organization_name ?? null,
    profile_id: conn.profile_id ?? null,
    onboarding_status: conn.onboarding_status ?? null,
    can_receive_payments: !!conn.can_receive_payments,
    can_receive_settlements: !!conn.can_receive_settlements,
    methods_enabled: conn.methods_enabled ?? [],
    last_error: conn.last_error ?? null,
    connected_at: conn.connected_at,
    last_synced_at: conn.last_synced_at ?? null,
  };
}

export async function getStatus(partnerId) {
  return publicView(await getConnection(partnerId));
}

// ─── start ────────────────────────────────────────────────────────────────────

async function createState(partnerId, flow, createdBy) {
  const state = crypto.randomBytes(24).toString('base64url');
  const { error } = await supabaseAdmin.from('mollie_oauth_states').insert({
    state_hash: sha256(state), partner_id: partnerId, flow, created_by: createdBy ?? null,
    expires_at: new Date(Date.now() + STATE_TTL_MS).toISOString(),
  });
  if (error) {
    if (tableMissing(error)) throw serviceError(503, 'connect_not_available');
    throw error;
  }
  return state;
}

function authorizeParams(state, { force = false } = {}) {
  return new URLSearchParams({
    client_id: process.env.MOLLIE_CONNECT_CLIENT_ID,
    redirect_uri: process.env.MOLLIE_CONNECT_REDIRECT_URI,
    state,
    scope: CONNECT_SCOPES.join(' '),
    response_type: 'code',
    approval_prompt: force ? 'force' : 'auto',
  });
}

/**
 * Returns the Mollie URL the business opens. flow 'connect' = sign in to an existing Mollie account; 'create' = a new Mollie account
 * prefilled with the business's details (Client Links API, needs LG_MOLLIE_ORG_TOKEN with clients.write).
 */
export async function startConnect(partnerId, { flow = 'connect', profileId } = {}) {
  if (!connectConfigured()) throw serviceError(503, 'connect_not_configured');
  if (flow === 'create') return startCreateAccount(partnerId, profileId);
  const state = await createState(partnerId, 'connect', profileId);
  return { url: `${MOLLIE_AUTHORIZE_URL}?${authorizeParams(state)}` };
}

function splitName(full) {
  const parts = String(full ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { givenName: '-', familyName: '-' };
  if (parts.length === 1) return { givenName: parts[0], familyName: parts[0] };
  return { givenName: parts[0], familyName: parts.slice(1).join(' ') };
}

async function startCreateAccount(partnerId, profileId) {
  const orgToken = process.env.LG_MOLLIE_ORG_TOKEN;
  if (!orgToken) throw serviceError(503, 'create_account_not_available');

  const [{ data: partner }, { data: owner }, { data: location }] = await Promise.all([
    supabaseAdmin.from('partners').select('id, name, email, locale, profile_id').eq('id', partnerId).maybeSingle(),
    supabaseAdmin.from('profiles').select('name, email').eq('id', profileId).maybeSingle(),
    supabaseAdmin.from('locations').select('kvk_number').eq('partner_id', partnerId).order('created_at', { ascending: true }).limit(1).maybeSingle(),
  ]);
  if (!partner) throw serviceError(404, 'business_not_found');

  const email = owner?.email ?? partner.email;
  const link = await connectClient(orgToken).clientLinks.create({
    owner: { email, ...splitName(owner?.name ?? partner.name), locale: partner.locale === 'en' ? 'en_US' : 'nl_NL' },
    name: partner.name,
    address: { country: 'NL' },
    ...(location?.kvk_number ? { registrationNumber: String(location.kvk_number) } : {}),
  });
  const state = await createState(partnerId, 'create', profileId);
  // Client Links send the business back to the app's own redirect URL; the helper adds client_id, state, scope and approval_prompt.
  const url = typeof link?.getClientLink === 'function'
    ? link.getClientLink({ clientId: process.env.MOLLIE_CONNECT_CLIENT_ID, state, scope: CONNECT_SCOPES.join(' '), approvalPrompt: 'force' })
    : null;
  if (!url) throw serviceError(502, 'mollie_client_link_failed');
  return { url };
}

// ─── callback ─────────────────────────────────────────────────────────────────

async function consumeState(state) {
  if (!state) throw serviceError(400, 'invalid_state');
  const { data, error } = await supabaseAdmin
    .from('mollie_oauth_states')
    .update({ used_at: new Date().toISOString() })
    .eq('state_hash', sha256(state))
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .select('partner_id, flow, created_by')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw serviceError(400, 'invalid_state');
  return data;
}

function tokenFields(token) {
  const expiresIn = Number(token.expires_in ?? token.expiresIn ?? 3600);
  return {
    access_token_cipher: encryptSecret(token.access_token ?? token.accessToken),
    access_token_expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
    ...((token.refresh_token ?? token.refreshToken) ? { refresh_token_cipher: encryptSecret(token.refresh_token ?? token.refreshToken) } : {}),
    ...(token.scope ? { scopes: token.scope } : {}),
  };
}

/** Mollie sends the business back here. Returns { partnerId } on success; throws a coded error otherwise. */
export async function handleCallback({ code, state, error: mollieError }) {
  const st = await consumeState(state);
  if (mollieError) throw serviceError(400, mollieError === 'access_denied' ? 'access_denied' : 'mollie_error', { partnerId: st.partner_id });
  if (!code) throw serviceError(400, 'missing_code', { partnerId: st.partner_id });

  let token;
  try {
    token = await oauthHost().oauth.create({
      ...appCredentials(),
      grant_type: 'authorization_code',
      code,
      redirect_uri: process.env.MOLLIE_CONNECT_REDIRECT_URI,
    });
  } catch (err) {
    console.error('[mollieConnect] token exchange failed:', err.message);
    throw serviceError(502, 'token_exchange_failed', { partnerId: st.partner_id });
  }

  const accessToken = token.access_token ?? token.accessToken;
  let org = null;
  try {
    org = await connectClient(accessToken).organizations.getCurrent();
  } catch (err) {
    console.error('[mollieConnect] organization read failed:', err.message);
  }

  const row = {
    partner_id: st.partner_id,
    mollie_organization_id: org?.id ?? null,
    mollie_organization_name: org?.name ?? null,
    testmode: connectTestmode(),
    status: 'connected',
    last_error: null,
    connected_by: st.created_by ?? null,
    connected_at: new Date().toISOString(),
    revoked_at: null,
    updated_at: new Date().toISOString(),
    ...tokenFields(token),
  };
  const { error } = await supabaseAdmin.from('mollie_connections').upsert(row, { onConflict: 'partner_id' });
  if (error) throw error;

  try {
    await syncConnection(st.partner_id);
  } catch (err) {
    console.error('[mollieConnect] first sync failed (business can retry):', err.message);
  }
  return { partnerId: st.partner_id, flow: st.flow };
}

// ─── tokens ───────────────────────────────────────────────────────────────────

/** A client for this connection with a valid access token (refreshed when it is about to expire). */
export async function clientForConnection(conn) {
  if (!conn || conn.status === 'revoked') throw serviceError(409, 'mollie_not_connected');
  const expiresAt = conn.access_token_expires_at ? new Date(conn.access_token_expires_at).getTime() : 0;
  let accessToken = decryptSecret(conn.access_token_cipher);
  if (!accessToken || expiresAt - Date.now() < REFRESH_MARGIN_MS) {
    const refreshToken = decryptSecret(conn.refresh_token_cipher);
    if (!refreshToken) throw serviceError(409, 'mollie_reconnect_required');
    let token;
    try {
      token = await oauthHost().oauth.create({ ...appCredentials(), grant_type: 'refresh_token', refresh_token: refreshToken });
    } catch (err) {
      await supabaseAdmin.from('mollie_connections').update({ status: 'error', last_error: 'refresh_failed', updated_at: new Date().toISOString() }).eq('id', conn.id);
      console.error('[mollieConnect] token refresh failed:', err.message);
      throw serviceError(409, 'mollie_reconnect_required');
    }
    const fields = tokenFields(token);
    await supabaseAdmin.from('mollie_connections').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', conn.id);
    accessToken = token.access_token ?? token.accessToken;
  }
  return connectClient(accessToken);
}

export async function getConnectionById(connectionId) {
  const { data, error } = await supabaseAdmin.from('mollie_connections').select(CONNECTION_FIELDS).eq('id', connectionId).maybeSingle();
  if (error) {
    if (tableMissing(error)) return null;
    throw error;
  }
  return data;
}

// ─── sync ─────────────────────────────────────────────────────────────────────

const methodId = (m) => (typeof m === 'string' ? m : m?.id);

/** Reads Mollie's onboarding status, picks or creates the website profile and switches on iDEAL / Apple Pay. */
export async function syncConnection(partnerId) {
  const conn = await getConnection(partnerId);
  if (!conn || conn.status === 'revoked') return publicView(conn);
  const testmode = connectTestmode();
  const client = await clientForConnection(conn);
  const patch = { last_synced_at: new Date().toISOString(), updated_at: new Date().toISOString(), testmode };

  try {
    const onboarding = await client.onboarding.get();
    patch.onboarding_status = ['needs-data', 'in-review', 'completed'].includes(onboarding?.status) ? onboarding.status : null;
    patch.can_receive_payments = !!onboarding?.canReceivePayments;
    patch.can_receive_settlements = !!onboarding?.canReceiveSettlements;
  } catch (err) {
    console.error('[mollieConnect] onboarding read failed:', err.message);
  }

  let profileId = conn.profile_id;
  try {
    if (!profileId) profileId = await pickOrCreateProfile(client, partnerId);
    patch.profile_id = profileId ?? null;
  } catch (err) {
    console.error('[mollieConnect] profile setup failed:', err.message);
    patch.last_error = 'profile_missing';
  }

  if (profileId) {
    for (const id of LG_GIFT_PAYMENT_METHODS) {
      try {
        await client.profileMethods.enable({ profileId, id });
      } catch (err) {
        // Apple Pay or iDEAL may need the business's own activation in Mollie; the active list below decides readiness.
        console.warn(`[mollieConnect] enable ${id} failed:`, err.message);
      }
    }
    try {
      const methods = await client.methods.list({ profileId, includeWallets: 'applepay', sequenceType: 'oneoff', ...(testmode ? { testmode: true } : {}) });
      patch.methods_enabled = [...methods].map(methodId).filter((m) => LG_GIFT_PAYMENT_METHODS.includes(m));
      if (patch.last_error === undefined) patch.last_error = patch.methods_enabled.length ? null : 'methods_missing';
    } catch (err) {
      console.error('[mollieConnect] methods read failed:', err.message);
    }
  }
  if (patch.last_error === undefined) patch.last_error = null;
  if (conn.status === 'error' && patch.last_error === null) patch.status = 'connected';

  const { error } = await supabaseAdmin.from('mollie_connections').update(patch).eq('id', conn.id);
  if (error) throw error;
  return publicView({ ...conn, ...patch });
}

async function pickOrCreateProfile(client, partnerId) {
  const profiles = [...(await client.profiles.page({ limit: 50 }))];
  const usable = profiles.filter((p) => p.status !== 'blocked');
  const verified = usable.find((p) => p.status === 'verified');
  if (verified || usable[0]) return (verified ?? usable[0]).id;

  // No website profile yet: create one from the Store Page.
  const [{ data: partner }, { data: location }] = await Promise.all([
    supabaseAdmin.from('partners').select('name, email').eq('id', partnerId).maybeSingle(),
    supabaseAdmin.from('locations').select('id, name, phone, website').eq('partner_id', partnerId).order('created_at', { ascending: true }).limit(1).maybeSingle(),
  ]);
  const storeUrl = location?.id && process.env.LG_FRONTEND_URL ? `${process.env.LG_FRONTEND_URL}/place/${location.id}` : null;
  const created = await client.profiles.create({
    name: location?.name ?? partner?.name ?? 'LocalGifts',
    website: location?.website || storeUrl || process.env.LG_FRONTEND_URL,
    email: partner?.email,
    phone: location?.phone || undefined,
    mode: connectTestmode() ? 'test' : 'live',
  });
  return created?.id ?? null;
}

// ─── payments ─────────────────────────────────────────────────────────────────

/** For a Gift purchase after the switch-over: the business's ready connection, or null. */
export async function getPaymentAccess(partnerId) {
  const conn = await getConnection(partnerId);
  if (!isReady(conn)) return null;
  const client = await clientForConnection(conn);
  return { client, connectionId: conn.id, profileId: conn.profile_id, testmode: connectTestmode(), methods: conn.methods_enabled ?? [] };
}

// ─── disconnect ───────────────────────────────────────────────────────────────

export async function disconnect(partnerId) {
  const conn = await getConnection(partnerId);
  if (!conn || conn.status === 'revoked') return publicView(conn);
  const refreshToken = decryptSecret(conn.refresh_token_cipher);
  if (refreshToken) {
    try {
      await oauthHost().oauth.revoke({ ...appCredentials(), token_type_hint: 'refresh_token', token: refreshToken });
    } catch (err) {
      console.warn('[mollieConnect] revoke at Mollie failed (local disconnect continues):', err.message);
    }
  }
  const patch = {
    status: 'revoked', revoked_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    access_token_cipher: null, refresh_token_cipher: null, access_token_expires_at: null,
    can_receive_payments: false, methods_enabled: [],
  };
  const { error } = await supabaseAdmin.from('mollie_connections').update(patch).eq('id', conn.id);
  if (error) throw error;
  return publicView({ ...conn, ...patch });
}

export { serviceError };
