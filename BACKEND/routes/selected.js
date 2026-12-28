// LocalGifts Selected · Haarlem 30: the personal invitation route (no account). Mounted at /selected in app.js.
import { Router } from 'express';
import { getSelectedPage, getSelectedPreview, postSelectedReply } from '../controllers/lg.selected.controller.js';

const router = Router();
router.get('/preview/:sig', getSelectedPreview);
router.get('/:token', getSelectedPage);
router.post('/:token', postSelectedReply);
export default router;
