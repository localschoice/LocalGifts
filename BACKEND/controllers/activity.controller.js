/**
 * controllers/activity.controller.js
 *
 * GET /api/activities — customer's activity/notification feed.
 */

import {
  listCustomerActivities,
  countUnreadActivities,
  markActivityRead,
  markActivityClicked,
  markAllActivitiesRead,
} from '../services/activity.service.js';
import { ACTIVITY_CATEGORY, ACTIVITY_TYPE } from '../constants/activities.js';

export async function listActivities(req, res) {
  try {
    const { customerId } = req.customer;

    const page  = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 20));
    const category = req.query.category || undefined;
    const type = req.query.type
      ? String(req.query.type).split(',').map((t) => t.trim()).filter(Boolean)
      : undefined;

    if (category && !Object.values(ACTIVITY_CATEGORY).includes(category)) {
      return res.status(400).json({
        error:   'invalid_category',
        message: `category must be one of: ${Object.values(ACTIVITY_CATEGORY).join(', ')}`,
      });
    }
    if (type && type.some((t) => !Object.values(ACTIVITY_TYPE).includes(t))) {
      return res.status(400).json({
        error:   'invalid_type',
        message: `type must be one of: ${Object.values(ACTIVITY_TYPE).join(', ')}`,
      });
    }

    const result = await listCustomerActivities(customerId, { page, limit, category, type });
    return res.status(200).json(result);
  } catch (err) {
    console.error('[activity] listActivities error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function getUnreadCount(req, res) {
  try {
    const { customerId } = req.customer;
    const unread_count = await countUnreadActivities(customerId);
    return res.status(200).json({ unread_count });
  } catch (err) {
    console.error('[activity] getUnreadCount error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function readActivity(req, res) {
  try {
    const { customerId } = req.customer;
    const found = await markActivityRead(customerId, req.params.id);
    if (!found) {
      return res.status(404).json({ error: 'not_found' });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[activity] readActivity error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function clickActivity(req, res) {
  try {
    const { customerId } = req.customer;
    const found = await markActivityClicked(customerId, req.params.id);
    if (!found) {
      return res.status(404).json({ error: 'not_found' });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[activity] clickActivity error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function readAllActivities(req, res) {
  try {
    const { customerId } = req.customer;
    await markAllActivitiesRead(customerId);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[activity] readAllActivities error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
