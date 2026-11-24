/**
 * jobs/matchingNotifications.js
 *
 * Daily sweep connecting customer_preferences + likes to new/expiring
 * Benefits and Locations, per the matching service (services/matching.service.js).
 *
 * For each customer who opted into a notification_key and has a qualifying
 * match:
 *   - always writes an in-app activity row (customer's notification feed)
 *   - queues an email-channel activity row too
 * Then sends ONE combined email per customer covering every match found
 * today (client requirement: max one email/customer/day).
 *
 * Dedup: activities.dedup_key has a unique index (migration 072) — a second
 * insert attempt for the same customer+item+channel fails silently via
 * createActivity's existing swallow-and-log behavior, so the same Benefit/
 * Location is never notified twice.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { createActivity } from '../services/activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { scoreMatch } from '../services/matching.service.js';
import { sendMatchingDigestEmail } from '../lib/email.js';

const NEW_ITEM_WINDOW_DAYS = 1; // this job runs daily — "new" = since yesterday's run

const LOCATION_SELECT = `
  id, name, slug, active, created_at,
  city:cities(name, area:areas(slug)),
  main_category:main_categories(slug),
  primary_label:category_labels!primary_label_id(name),
  location_secondary_labels(label:category_labels(name)),
  deals(*)
`;

function dealTitle(deal, locale) {
  return locale === 'en'
    ? (deal.title_en || deal.title_nl || deal.title)
    : (deal.title_nl || deal.title_en || deal.title);
}

export async function notifyMatchingCustomers() {
  const now = new Date();
  const sinceMs = now.getTime() - NEW_ITEM_WINDOW_DAYS * 24 * 60 * 60 * 1000;

  const { data: locations, error: locationsError } = await supabaseAdmin
    .from('locations')
    .select(LOCATION_SELECT)
    .eq('active', true);

  if (locationsError) {
    console.error('[matchingNotifications] Failed to load locations:', locationsError.message);
    return;
  }

  const { data: prefsRows, error: prefsError } = await supabaseAdmin
    .from('customer_preferences')
    .select('customer_id, area_slugs, city_names, category_slugs, cuisine_names, notification_keys');

  if (prefsError) {
    console.error('[matchingNotifications] Failed to load preferences:', prefsError.message);
    return;
  }

  const candidates = (prefsRows ?? []).filter((p) => (p.notification_keys ?? []).length > 0);
  console.log(
    `[matchingNotifications] ${locations?.length ?? 0} active location(s) loaded, ` +
    `${candidates.length}/${prefsRows?.length ?? 0} customer(s) opted into at least one notification type`,
  );
  if (!candidates.length) {
    console.log('[matchingNotifications] No customers opted into any notification type — nothing to do');
    return;
  }

  const customerIds = candidates.map((p) => p.customer_id);

  const [{ data: profiles }, { data: likeRows }, { data: passRows }] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, name, email, locale').in('id', customerIds),
    supabaseAdmin.from('likes').select('customer_id, entity_type, entity_id').in('customer_id', customerIds),
    supabaseAdmin.from('passes').select('customer_id, status, expiration_date').in('customer_id', customerIds).eq('status', 'active'),
  ]);

  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));

  const likesByCustomer = new Map();
  for (const row of likeRows ?? []) {
    if (!likesByCustomer.has(row.customer_id)) {
      likesByCustomer.set(row.customer_id, { location_ids: new Set(), deal_ids: new Set() });
    }
    const bucket = likesByCustomer.get(row.customer_id);
    if (row.entity_type === 'location') bucket.location_ids.add(row.entity_id);
    else bucket.deal_ids.add(row.entity_id);
  }

  const activePassCustomerIds = new Set(
    (passRows ?? []).filter((p) => new Date(p.expiration_date) > now).map((p) => p.customer_id),
  );

  let inAppCount = 0;
  let emailCount = 0;

  for (const prefs of candidates) {
    const customerId = prefs.customer_id;
    const profile = profileById.get(customerId);
    if (!profile) continue;

    const keys = prefs.notification_keys ?? [];
    const wantsNewBenefits = keys.includes('new_benefits');
    const wantsNewLocations = keys.includes('new_locations');
    const wantsExpiring = keys.includes('expiring_benefits');
    if (!wantsNewBenefits && !wantsNewLocations && !wantsExpiring) continue;

    console.log(`[matchingNotifications] Evaluating customer ${profile.email} (${customerId}) — wants: ${keys.join(', ')}`);

    const ctx = {
      preferences: prefs,
      followedLocationIds: likesByCustomer.get(customerId)?.location_ids ?? new Set(),
      followedDealIds: likesByCustomer.get(customerId)?.deal_ids ?? new Set(),
      isLoggedIn: true,
      hasActivePass: activePassCustomerIds.has(customerId),
      now,
    };

    const digestItems = [];

    for (const location of locations ?? []) {
      const isNewLocation = new Date(location.created_at).getTime() >= sinceMs;

      for (const deal of location.deals ?? []) {
        const match = scoreMatch({ location, deal, ...ctx });
        if (!match.qualifiesForNotification) continue;

        const isNewDeal = !!deal.published_at && new Date(deal.published_at).getTime() >= sinceMs;

        let type, kind, title, description;
        if (match.isExpiringSoon && wantsExpiring) {
          type = ACTIVITY_TYPE.BENEFIT_EXPIRING_SOON;
          kind = 'expiring';
          title = 'Benefit ending soon';
          description = `${dealTitle(deal, profile.locale)} at ${location.name} ends soon`;
        } else if (isNewDeal && wantsNewBenefits) {
          type = ACTIVITY_TYPE.MATCHING_BENEFIT;
          kind = 'benefit';
          title = 'New benefit matching your preferences';
          description = `${dealTitle(deal, profile.locale)} at ${location.name}`;
        } else if (isNewLocation && wantsNewLocations) {
          type = ACTIVITY_TYPE.MATCHING_LOCATION;
          kind = 'location';
          title = 'New spot matching your preferences';
          description = location.name;
        } else {
          continue;
        }

        const url = `/locations/${location.slug}`;
        const dedupBase = `${type}:${customerId}:${deal.id}`;
        const metadata = { location_id: location.id, deal_id: deal.id, location_slug: location.slug };

        console.log(
          `[matchingNotifications]   match: type=${type} location="${location.name}" deal=${deal.id} ` +
          `score=${match.score} reasons=[${match.reasons.join(', ')}]`,
        );

        const inApp = await createActivity({
          customerId, type, title, description, metadata,
          notificationType: type, locationId: location.id, dealId: deal.id,
          channel: 'in_app', language: profile.locale, dedupKey: `${dedupBase}:in_app`,
        });
        if (inApp) {
          inAppCount++;
          console.log(`[matchingNotifications]     -> in-app activity created (id=${inApp.id})`);
        } else {
          console.log('[matchingNotifications]     -> in-app skipped (already notified or insert failed, see above)');
        }

        const emailRow = await createActivity({
          customerId, type, title, description, metadata,
          notificationType: type, locationId: location.id, dealId: deal.id,
          channel: 'email', language: profile.locale, dedupKey: `${dedupBase}:email`,
        });
        if (emailRow) {
          digestItems.push({ kind, title: description, url });
          console.log(`[matchingNotifications]     -> queued for today's digest email (id=${emailRow.id})`);
        } else {
          console.log('[matchingNotifications]     -> email skipped (already queued/sent, see above)');
        }
      }
    }

    if (digestItems.length && profile.email) {
      try {
        await sendMatchingDigestEmail({
          to: profile.email,
          name: profile.name,
          items: digestItems,
          locale: profile.locale,
        });
        emailCount++;
        console.log(`[matchingNotifications]   -> digest email sent to ${profile.email} (${digestItems.length} item(s))`);
      } catch (err) {
        console.error(`[matchingNotifications] Email send failed for customer ${customerId}:`, err.message);
      }
    } else {
      console.log(`[matchingNotifications]   -> no new matches for ${profile.email} this run`);
    }
  }

  console.log(`[matchingNotifications] Created ${inAppCount} in-app notification(s), sent ${emailCount} digest email(s)`);
}
