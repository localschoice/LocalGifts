import express from 'express';
import * as locationsController from '../controllers/locations.controller.js';
import * as offersController from '../controllers/offers.controller.js';
import * as cartController from '../controllers/cart.controller.js';
import * as fulfilmentController from '../controllers/fulfilment.controller.js';
import { optionalCustomerAuth } from '../middleware/optionalCustomerAuth.js';
import { requireCustomerAuth } from '../middleware/requireCustomerAuth.js';

const router = express.Router();

router.get('/', optionalCustomerAuth, locationsController.getActiveLocations);
router.get('/:slug', optionalCustomerAuth, locationsController.getLocationBySlug);
router.get('/:slug/offers', offersController.getLocationOffers);
router.get('/:slug/fulfilment-options', fulfilmentController.getFulfilmentOptions);

router.get('/:slug/cart', requireCustomerAuth, cartController.getCart);
router.post('/:slug/cart/items', requireCustomerAuth, cartController.addItem);
router.patch('/:slug/cart/items/:itemId', requireCustomerAuth, cartController.updateItem);
router.delete('/:slug/cart/items/:itemId', requireCustomerAuth, cartController.removeItem);
router.delete('/:slug/cart', requireCustomerAuth, cartController.clearCart);
router.patch('/:slug/cart/benefit', requireCustomerAuth, cartController.setBenefit);
router.patch('/:slug/cart/fulfilment', requireCustomerAuth, cartController.setFulfilment);
router.patch('/:slug/cart/contact', requireCustomerAuth, cartController.setContact);
router.post('/:slug/cart/checkout', requireCustomerAuth, cartController.checkout);

export default router;
