/**
 * routes/lg.customer.js
 *
 * TASK 20 — customer-AUTHENTICATED LocalGifts routes: My Gifts, Given, and
 * the received-gift claim action. Deliberately a separate file from
 * routes/lg.js, not routes added there — routes/lg.js's own header comment
 * states "No authentication anywhere in this file," and this project's
 * established precedent for a distinct LG concern (routes/lg.scan.js, public
 * scan-token-secured, mounted separately at /api/lg/scan) is to give it its
 * own route file even while sharing the /api/lg prefix family, rather than
 * growing one file to cover every kind of auth.
 *
 * Every route here requires requireCustomerAuth (router.use below) — no
 * guest access, unlike everything in routes/lg.js.
 *
 * Routes:
 *   GET   /api/lg/me/gifts                              → My Gifts (Active/Used tabs)
 *   GET   /api/lg/me/gifts/:instanceId                   → single owned gift (Detail + Use, TASK 27)
 *   GET   /api/lg/me/gifts/:instanceId/voucher-download  → the voucher for a card download, 410/409 when it can no longer be saved
 *   GET   /api/lg/me/given                               → Given (sent gifts)
 *   GET   /api/lg/me/given/:instanceId                   → single Given gift (Detail, TASK 28)
 *   POST  /api/lg/me/gifts/:instanceId/resend            → resend/correct delivery (TASK 28, Idempotency-Key required)
 *   PATCH /api/lg/me/gifts/:instanceId/schedule          → reschedule a still-scheduled delivery (TASK 28)
 *   POST  /api/lg/me/gifts/:instanceId/cancel-schedule   → cancel a still-scheduled delivery (TASK 28)
 *   POST  /api/lg/reveal/:secure_token/claim             → attach a received gift to this account (RCV-02)
 *   PATCH /api/lg/me/profile                             → update own name/locale (TASK 31)
 *   GET   /api/lg/me/settings                            → notification settings (TASK 31)
 *   PATCH /api/lg/me/settings                             → update notification settings (TASK 31)
 *   GET   /api/lg/me/preferences                          → location + interest preferences (UXUI pack §15)
 *   PATCH /api/lg/me/preferences                          → update preferences (UXUI pack §15)
 *   GET    /api/lg/me/calendar/dates                      → list personal dates (review-doc item 7)
 *   POST   /api/lg/me/calendar/dates                      → create a personal date
 *   PATCH  /api/lg/me/calendar/dates/:dateId               → update a personal date
 *   DELETE /api/lg/me/calendar/dates/:dateId               → delete a personal date
 *   GET    /api/lg/me/calendar/holiday-preferences         → every active holiday + this customer's enabled state
 *   PUT    /api/lg/me/calendar/holiday-preferences/:holidayId → set one holiday's enabled state
 *   GET    /api/lg/me/calendar/reminder-settings           → Settings → Gift reminders
 *   PATCH  /api/lg/me/calendar/reminder-settings           → update Gift reminder settings
 */

import { Router } from 'express';
import { requireCustomerAuth } from '../middleware/requireCustomerAuth.js';
import { requireIdempotencyKey } from '../middleware/requireIdempotencyKey.js';
import { IDEMPOTENT_COMMAND } from '../constants/idempotency.js';
import {
  getMyGifts, getMyGiftDetail, getMyGiftVoucherDownload, postGiftReaction, getGiven, getGivenDetail,
  resendOrCorrectDelivery, rescheduleGift, cancelScheduledDelivery,
  claimReceivedGift, patchProfile, getSettings, patchSettings,
  getMyCards, getMyCardDetail, claimReceivedCard,
  getPreferences, patchPreferences,
  getOnboarding, startOnboardingHandler, saveOnboardingHandler, completeOnboardingHandler, skipOnboardingHandler,
} from '../controllers/lg.customer.controller.js';
import {
  getPersonalDates, postPersonalDate, patchPersonalDate, removePersonalDate,
  getPeople, postPerson, patchPerson, removePerson,
  getHolidayPreferences, putHolidayPreference,
  getGiftReminderSettings, patchGiftReminderSettings,
} from '../controllers/giftCalendar.controller.js';

import { requireLgCardEnabled } from '../middleware/requireLgCardEnabled.js';
import { getMyGiftRedemptionStatus } from '../controllers/lg.redemptionStatus.controller.js';
import * as contactConsent from '../controllers/lg.contactConsent.controller.js';
import * as wishlist from '../controllers/lg.wishlist.controller.js';
import * as invites from '../controllers/lg.invites.controller.js';
import multer from 'multer';
import { postRenewReceiptCode } from '../controllers/lg.giftReceiptCode.controller.js';
import * as kidsFamily from '../controllers/kids.family.controller.js';
import { requireChildProfilesOn } from '../middleware/requireChildSession.js';
import { getVoorJouQuestion, postQuestionEvent, postReturnFeedback } from '../controllers/lg.voorJou.controller.js';
const router = Router();

// Invite V2 (1 Dec 2026): the card-front photo. 5 MB (lib/imageValidation checks the real bytes), one file field "image".
const invitePhoto = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const invitePhotoUpload = (req, res, next) => invitePhoto.single('image')(req, res, (err) => {
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'image_too_large', message: 'File exceeds 5MB limit' });
  if (err) return res.status(400).json({ error: 'upload_failed', message: err.message });
  return next();
});

router.use(requireCustomerAuth);

// LocalGifts for Kids, phase 2 (migration 273): My family. 404 child_profiles_off while child profiles are switched off.
const family = Router();
family.use(requireChildProfilesOn);
family.get('/children', kidsFamily.listChildren);
family.post('/children', kidsFamily.createChild);
family.get('/children/:id', kidsFamily.getChild);
family.patch('/children/:id', kidsFamily.updateChild);
family.delete('/children/:id', kidsFamily.deleteChild);
family.post('/children/:id/child-session', kidsFamily.createChildSession);
family.post('/children/:id/assignments', kidsFamily.assignGift);
family.delete('/children/:id/assignments/:instanceId', kidsFamily.unassignGift);
family.delete('/children/:id/wishes/:giftId', kidsFamily.removeChildWish);
family.delete('/children/:id/drafts/:draftId', kidsFamily.removeChildDraft);
family.post('/intents/:id/resolve', kidsFamily.resolveIntent);
router.use('/me/family', family);

router.get('/me/gifts', getMyGifts);
router.get('/me/gifts/:instanceId', getMyGiftDetail); // TASK 27, Part A
router.get('/me/gifts/:instanceId/voucher-download', getMyGiftVoucherDownload); // 27 Nov 2026: current status checked on every card download
router.get('/me/gifts/:instanceId/redemption-status', getMyGiftRedemptionStatus); // additional task #3 (30 Nov): polled while the QR is shown
// Haarlem pilot (10 Dec 2026): verified redeemer proof + Q04 contact permission on the success screen, and Contactvoorkeuren.
router.post('/me/gifts/:instanceId/redemption-confirmed', contactConsent.postMyRedemptionConfirmed);
router.post('/me/gifts/:instanceId/contact-question', contactConsent.postMyContactQuestion);
router.post('/me/gifts/:instanceId/contact-consent', contactConsent.postMyContactConsent);
router.get('/me/contact-consents', contactConsent.getMyContactConsents);
router.patch('/me/contact-consents/:consentId', contactConsent.patchMyContactConsent);
router.post('/me/contact-consents/:consentId/withdraw', contactConsent.postWithdrawMyContactConsent);
router.post('/me/contact-consents/:consentId/resubscribe', contactConsent.postResubscribeMyContactConsent);
router.post('/me/gifts/:instanceId/reaction', postGiftReaction); // Review #1 - recipient reaction
router.get('/me/given', getGiven);
router.get('/me/given/:instanceId', getGivenDetail); // TASK 28, Part A
router.post('/me/given/:instanceId/receipt-code', postRenewReceiptCode); // Gift security (7 Dec 2026): New code for a shared Gift
router.post('/me/gifts/:instanceId/resend', requireIdempotencyKey(IDEMPOTENT_COMMAND.CORRECT_DELIVERY), resendOrCorrectDelivery); // TASK 28, Part B/C
router.patch('/me/gifts/:instanceId/schedule', rescheduleGift); // TASK 28, Part D — no Idempotency-Key, see controller's own doc comment
router.post('/me/gifts/:instanceId/cancel-schedule', cancelScheduledDelivery); // TASK 28, Part E — no Idempotency-Key, see controller's own doc comment
router.post('/reveal/:secure_token/claim', claimReceivedGift);

// Likes & Wishlist V3 (1 Dec 2026): the signed-in customer's own Wishlist (max nine) and its share link.
router.get('/me/wishlist', wishlist.getMyWishlist);
router.post('/me/wishlist/items', wishlist.postWish); // { gift_id, replace_item_id? }
router.delete('/me/wishlist/items/:itemId', wishlist.deleteWishItem); // Manage: remove one wish, the Like stays
router.delete('/me/wishlist/gift/:giftId', wishlist.deleteWishForGift); // Gift page toggle off, the Like stays
router.delete('/me/wishlist/source/:giftId', wishlist.deleteSourceLikeAndWishes); // "Uit beide verwijderen": linked wish(es) + Like
router.post('/me/wishlist/share', wishlist.postShare);
router.delete('/me/wishlist/share', wishlist.deleteShare);

// Invite V2 (1 Dec 2026): the signed-in organiser's own invitations ("Mijn uitnodigingen"), their responses and the Wishlist link.
router.get('/me/invites', invites.listMine);
router.post('/me/invites', invites.createMine);
router.post('/me/invites/photo', invitePhotoUpload, invites.uploadPhoto);
router.get('/me/invites/:id', invites.getMine);
router.patch('/me/invites/:id', invites.updateMine); // edit; the share link stays the same
router.post('/me/invites/:id/cancel', invites.cancelMine);
router.patch('/me/invites/:id/responses/:responseId', invites.correctResponse);
router.delete('/me/invites/:id/responses/:responseId', invites.deleteResponse);
router.post('/me/invites/:id/wishlist', invites.enableWishlist); // { consent: true }
router.delete('/me/invites/:id/wishlist', invites.disableWishlist);

// Review-doc item 6 ("LG Card") — "My Cards" + claim, same shape as the
// gift routes directly above.
router.get('/me/cards', requireLgCardEnabled, getMyCards);
router.get('/me/cards/:cardId', requireLgCardEnabled, getMyCardDetail);
router.post('/cards/:secure_token/claim', requireLgCardEnabled, claimReceivedCard);
router.patch('/me/profile', patchProfile); // TASK 31, Part C/D — no Idempotency-Key, a plain profiles field write, same reasoning as Reschedule
router.get('/me/settings', getSettings); // TASK 31, Part D
router.patch('/me/settings', patchSettings); // TASK 31, Part D — no Idempotency-Key, same reasoning

// UXUI pack §15 ("Profile") — Preferences (location + interests), direct
// user request. Same "no Idempotency-Key" reasoning as Settings above —
// a plain upsert, safe to retry.
router.get('/me/preferences', getPreferences);
router.patch('/me/preferences', patchPreferences);
// Review #19 - consumer onboarding (status/step/selections stored in the database)
router.get('/me/onboarding', getOnboarding);
router.post('/me/onboarding/start', startOnboardingHandler);
router.patch('/me/onboarding', saveOnboardingHandler);
router.post('/me/onboarding/complete', completeOnboardingHandler);
router.post('/me/onboarding/skip', skipOnboardingHandler);

// Review-doc item 7 ("Gift Calendar") — personal dates require a real
// account per direct user request; the list endpoint itself
// (GET /api/lg/calendar) is public (routes/lg.js), these are not.
// LocalGifts 1.0 section 9: people are created once and reused by every occasion and every year.
router.get('/me/calendar/people', getPeople);
router.post('/me/calendar/people', postPerson);
router.patch('/me/calendar/people/:personId', patchPerson);
router.delete('/me/calendar/people/:personId', removePerson);
router.get('/me/calendar/dates', getPersonalDates);
router.post('/me/calendar/dates', postPersonalDate);
router.patch('/me/calendar/dates/:dateId', patchPersonalDate);
router.delete('/me/calendar/dates/:dateId', removePersonalDate);
router.get('/me/calendar/holiday-preferences', getHolidayPreferences);
router.put('/me/calendar/holiday-preferences/:holidayId', putHolidayPreference);
router.get('/me/calendar/reminder-settings', getGiftReminderSettings);

// Haarlem pilot "Voor jou" (migration 268): one proactive question (Q01-Q03 caps), question events, Q03 return feedback
router.get('/me/voor-jou/question', getVoorJouQuestion);
router.post('/me/questions/events', postQuestionEvent);
router.post('/me/return-feedback', postReturnFeedback);
router.patch('/me/calendar/reminder-settings', patchGiftReminderSettings);

export default router;
