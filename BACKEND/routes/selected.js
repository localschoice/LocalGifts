// LocalGifts Selected · Haarlem 30: the personal invitation route (no account). Mounted at /selected in app.js.
import { Router } from 'express';
import { getSelectedPage, getSelectedPreview, postSelectedReply } from '../controllers/lg.selected.controller.js';
import { selectedRegistryMiddleware } from '../services/lg.selected.businesses.service.js';

const router = Router();
// The live business list (client's 30 plus Admin changes, migration 283).
router.use(selectedRegistryMiddleware);
router.get('/preview/:sig', getSelectedPreview);
router.get('/:token', getSelectedPage);
router.post('/:token', postSelectedReply);
export default router;
