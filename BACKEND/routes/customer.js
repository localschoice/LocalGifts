import { Router } from 'express';
import { requireCustomerAuth } from '../middleware/requireCustomerAuth.js';
import { me, myPass, invoices, deleteAccount } from '../controllers/customer.controller.js';
import { getPreferences, updatePreferences, completeOnboarding } from '../controllers/customer.preferences.controller.js';
import {
  getActiveAddress, putActiveAddress, deleteActiveAddress,
  listSavedAddresses, createSavedAddress, updateSavedAddress, deleteSavedAddress,
} from '../controllers/customer.address.controller.js';
import { getCustomerPlaces } from '../controllers/customer.places.controller.js';
import { getCustomerForYou } from '../controllers/customer.forYou.controller.js';

const router = Router();

router.get('/me', requireCustomerAuth, me);
router.get('/pass', requireCustomerAuth, myPass);
router.get('/invoices', requireCustomerAuth, invoices);
router.delete('/me', requireCustomerAuth, deleteAccount);

router.get('/preferences', requireCustomerAuth, getPreferences);
router.patch('/preferences', requireCustomerAuth, updatePreferences);
router.post('/onboarding/complete', requireCustomerAuth, completeOnboarding);

router.get('/active-address', requireCustomerAuth, getActiveAddress);
router.put('/active-address', requireCustomerAuth, putActiveAddress);
router.delete('/active-address', requireCustomerAuth, deleteActiveAddress);

router.get('/addresses', requireCustomerAuth, listSavedAddresses);
router.post('/addresses', requireCustomerAuth, createSavedAddress);
router.patch('/addresses/:id', requireCustomerAuth, updateSavedAddress);
router.delete('/addresses/:id', requireCustomerAuth, deleteSavedAddress);

// "Your places" — locations the member has liked and/or ordered from,
// scoped to one category. Backs the My LC category detail view.
router.get('/places', requireCustomerAuth, getCustomerPlaces);

// "For You" triage strip — benefits tagged new/update/not-yet-redeemed.
// Backs the My LC Home tab.
router.get('/for-you', requireCustomerAuth, getCustomerForYou);

export default router;
