/**
 * jobs/recomputeEngagement.js
 *
 * Nightly sweep for the Member x Location Engagement Engine (Module D).
 * Unlike Rank (recomputed inline in engagement.service.js#recordValidActivity
 * on every new event), Engagement is genuinely bidirectional — a member who
 * goes quiet should drop from High back to Low without any new (negative)
 * event, purely because time passed. Nothing fires when a member simply
 * stops visiting, so this has to be a periodic walk rather than event-driven.
 *
 * Walks every member_location_relationships row in batches, computes
 * recency (last_valid_activity_at) and frequency (valid activity events
 * within the location's effective Activity Window — see engagement.service.js
 * #getEffectiveActivityWindowDays) per row, and writes engagement +
 * engagement_updated_at when it changed.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { computeEngagement } from '../services/engagement.service.js';
import { DEFAULT_ACTIVITY_WINDOW_DAYS } from '../constants/engagement.js';

const BATCH_SIZE = 500;

export async function recomputeEngagement() {
  // Cache category default windows once per run — avoids an N+1 lookup per
  // relationship row (locations.main_category_id → main_categories).
  const { data: categories, error: categoriesError } = await supabaseAdmin
    .from('main_categories')
    .select('id, default_activity_window_days');
  if (categoriesError) {
    console.error('[recomputeEngagement] Failed to load main_categories:', categoriesError.message);
    return;
  }
  const categoryWindowById = new Map((categories ?? []).map((c) => [c.id, c.default_activity_window_days]));

  let processed = 0;
  let updated = 0;
  let from = 0;

  for (;;) {
    const { data: rows, error } = await supabaseAdmin
      .from('member_location_relationships')
      .select('id, customer_id, location_id, engagement, last_valid_activity_at, location:locations(activity_window_days_override, main_category_id)')
      .order('id', { ascending: true })
      .range(from, from + BATCH_SIZE - 1);

    if (error) {
      console.error('[recomputeEngagement] Failed to load relationships:', error.message);
      return;
    }
    if (!rows || rows.length === 0) break;

    for (const row of rows) {
      processed++;

      const windowDays =
        row.location?.activity_window_days_override ??
        categoryWindowById.get(row.location?.main_category_id) ??
        DEFAULT_ACTIVITY_WINDOW_DAYS;

      const windowStart = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000).toISOString();
      const { count, error: countError } = await supabaseAdmin
        .from('member_location_activity_events')
        .select('id', { count: 'exact', head: true })
        .eq('customer_id', row.customer_id)
        .eq('location_id', row.location_id)
        .gte('occurred_at', windowStart);

      if (countError) {
        console.error('[recomputeEngagement] Failed to count activity events:', countError.message);
        continue;
      }

      const newEngagement = computeEngagement({
        last_valid_activity_at: row.last_valid_activity_at,
        activityCountInWindow: count ?? 0,
        windowDays,
      });

      if (newEngagement !== row.engagement) {
        const { error: updateError } = await supabaseAdmin
          .from('member_location_relationships')
          .update({ engagement: newEngagement, engagement_updated_at: new Date().toISOString() })
          .eq('id', row.id);

        if (updateError) {
          console.error('[recomputeEngagement] Failed to update relationship:', row.id, updateError.message);
          continue;
        }
        updated++;
      }
    }

    from += BATCH_SIZE;
  }

  console.log(`[recomputeEngagement] Processed ${processed} relationship(s), updated ${updated}`);
}
