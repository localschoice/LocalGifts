/**
 * routes/activity.js
 *
 * Customer-facing activity/notification feed (mounted at /api/activities in app.js)
 */

import { Router } from 'express';
import { requireCustomerAuth } from '../middleware/requireCustomerAuth.js';
import {
  listActivities,
  getUnreadCount,
  readActivity,
  clickActivity,
  readAllActivities,
} from '../controllers/activity.controller.js';

const router = Router();

router.use(requireCustomerAuth);

router.get('/', listActivities);
router.get('/unread-count', getUnreadCount);
router.post('/read-all', readAllActivities);
router.post('/:id/read', readActivity);
router.post('/:id/click', clickActivity);

export default router;
