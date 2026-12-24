/**
 * LocalGifts for Kids, phase 2: child-mode endpoints, mounted at /api/lg/kids/child (app.js, BEFORE lgCustomerRouter, whose blanket
 * requireCustomerAuth would otherwise 401 every request here). Credential = the X-LG-Child-Session token only; an adult bearer is
 * neither needed nor accepted. Everything answers 404 child_profiles_off while child profiles are switched off, and no-store.
 */
import { Router } from 'express';
import { requireChildProfilesOn, requireChildSession } from '../middleware/requireChildSession.js';
import * as kids from '../controllers/kids.family.controller.js';

const router = Router();
router.use(requireChildProfilesOn, requireChildSession);

router.get('/me', kids.childMe);
router.delete('/session', kids.childEndSession);

router.get('/wishes', kids.childWishes);
router.post('/wishes', kids.childAddWish);
router.delete('/wishes/:giftId', kids.childRemoveWish);

router.get('/places', kids.childPlaces);
router.post('/places', kids.childAddPlace);
router.delete('/places/:locationId', kids.childRemovePlace);

router.get('/drafts', kids.childDrafts);
router.post('/drafts', kids.childCreateDraft);
router.patch('/drafts/:id', kids.childUpdateDraft);
router.delete('/drafts/:id', kids.childDeleteDraft);

router.get('/gifts', kids.childGifts);
router.get('/gifts/:instanceId', kids.childGift);

router.post('/intents', kids.childIntent);

export default router;
