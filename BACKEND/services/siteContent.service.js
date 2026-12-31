/**
 * services/siteContent.service.js
 *
 * Two Admin-editable text settings from the client's brief of 31 Dec 2026, both stored in the existing site_settings table (no
 * migration):
 *   - `site_contact`: the LocalGifts contact details shown on the Coming Soon page and in every Selected invitation email.
 *   - `selected_page_texts`: the Selected ideas-page questions, answers and buttons (lib/selected/pageTexts.js).
 *
 * Both are read on every personal-page view and every email, so reads are cached for a short time per server instance. A save
 * clears this instance's cache; other instances catch up within CACHE_MS.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { logGiveAdminAuditEvent } from './adminGive.audit.service.js';
import { PLATFORM_AUDIT_ACTION, PLATFORM_ENTITY_TYPE } from '../constants/platformAuditEvents.js';
import { normalizeSiteContact, siteContactOrDefault, SiteContactError } from '../lib/siteContact.js';
import { normalizePageTexts, pageTextsOrDefault, PageTextError } from '../lib/selected/pageTexts.js';

const CACHE_MS = 30_000;

const SETTINGS = {
  contact: {
    key: 'site_contact',
    auditId: '00000000-0000-4000-8000-000000000310',
    action: PLATFORM_AUDIT_ACTION.SITE_CONTACT_CHANGED,
    normalize: normalizeSiteContact,
    orDefault: siteContactOrDefault,
  },
  pageTexts: {
    key: 'selected_page_texts',
    auditId: '00000000-0000-4000-8000-000000000311',
    action: PLATFORM_AUDIT_ACTION.SELECTED_PAGE_TEXTS_CHANGED,
    normalize: normalizePageTexts,
    orDefault: pageTextsOrDefault,
  },
};

const cache = new Map();

export function clearSiteContentCache() { cache.clear(); }

async function readSetting(name) {
  const spec = SETTINGS[name];
  const { data, error } = await supabaseAdmin
    .from('site_settings')
    .select('value, updated_at, updated_by')
    .eq('key', spec.key)
    .maybeSingle();
  if (error) throw error;
  return { value: spec.orDefault(data?.value), saved: !!data, updated_at: data?.updated_at ?? null, updated_by: data?.updated_by ?? null };
}

/**
 * The value used by pages and emails. If the database cannot be read the defaults are used rather than failing a page view or an
 * email: these are display texts, and the defaults are the client's own wording.
 */
async function cachedValue(name) {
  const hit = cache.get(name);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  try {
    const { value } = await readSetting(name);
    cache.set(name, { at: Date.now(), value });
    return value;
  } catch (err) {
    console.error(`[siteContent] reading ${SETTINGS[name].key} failed, using defaults:`, err?.message ?? err);
    return hit?.value ?? SETTINGS[name].orDefault(null);
  }
}

async function saveSetting(name, input, admin) {
  const spec = SETTINGS[name];
  let value;
  try { value = spec.normalize(input); }
  catch (err) {
    if (err instanceof SiteContactError || err instanceof PageTextError) {
      return { ok: false, status: 400, error: 'invalid_value', field: err.field, form: err.form, code: err.code };
    }
    throw err;
  }

  const current = await readSetting(name);
  if (current.saved && JSON.stringify(current.value) === JSON.stringify(value)) return { ok: true, ...current };

  const { data, error } = await supabaseAdmin
    .from('site_settings')
    .upsert({ key: spec.key, value, updated_by: admin?.email ?? null }, { onConflict: 'key' })
    .select('value, updated_at, updated_by')
    .single();
  if (error) throw error;
  cache.delete(name);

  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.SITE_CONTENT,
    entityId: spec.auditId,
    action: spec.action,
    actorId: admin?.sub,
    metadata: { key: spec.key, from: current.value, to: value },
  });

  return { ok: true, value: spec.orDefault(data.value), saved: true, updated_at: data.updated_at, updated_by: data.updated_by };
}

export const getSiteContact = () => cachedValue('contact');
export const getSiteContactAdmin = () => readSetting('contact');
export const setSiteContact = ({ value, admin }) => saveSetting('contact', value, admin);

export const getSelectedPageTexts = () => cachedValue('pageTexts');
export const getSelectedPageTextsAdmin = () => readSetting('pageTexts');
export const setSelectedPageTexts = ({ value, admin }) => saveSetting('pageTexts', value, admin);
