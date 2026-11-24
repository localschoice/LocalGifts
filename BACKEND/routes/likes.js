/**
 * routes/likes.js
 *
 * Customer-facing likes routes (mounted at /api/likes in app.js)
 */

import { Router } from 'express';
import { requireCustomerAuth } from '../middleware/requireCustomerAuth.js';
import { createLike, patchLike, deleteLike, listLikes, listLikedIds } from '../controllers/likes.controller.js';

const router = Router();

router.use(requireCustomerAuth);

router.get('/ids', listLikedIds);
router.get('/', listLikes);
router.post('/', createLike);
router.patch('/:entity_type/:entity_id', patchLike);
router.delete('/:entity_type/:entity_id', deleteLike);

export default router;
