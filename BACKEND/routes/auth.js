import { Router } from 'express';
import { register, login, logout, forgotPassword, resetPassword, googleRedirect, googleSession, googleComplete, googleStatus, resendVerification, redirectToApp } from '../controllers/customer.auth.controller.js';
import { requireCustomerAuth } from '../middleware/requireCustomerAuth.js';
import { publicFormThrottle } from '../middleware/publicFormThrottle.js';

const router = Router();

// Per-IP brakes (middleware/publicFormThrottle.js, 10-minute window). Login itself has a database-backed lockout instead
// (services/loginThrottle.service.js), since password guessing is the attack that needs to hold across instances.
router.post('/register', publicFormThrottle('auth-register', { max: 10 }), register);
router.post('/login', login);
router.post('/logout', logout);
router.post('/forgot-password', publicFormThrottle('auth-forgot', { max: 5 }), forgotPassword);
router.post('/reset-password', publicFormThrottle('auth-reset', { max: 10 }), resetPassword);
router.post('/resend-verification', publicFormThrottle('auth-resend', { max: 5 }), resendVerification);
router.get('/google', googleRedirect);
router.post('/google/session', googleSession);
router.get('/google/status', requireCustomerAuth, googleStatus); // must this Google account still accept the Terms?
router.post('/google/complete', requireCustomerAuth, googleComplete); // language + Terms for a new Google account
// The one Supabase-facing redirect hop (see redirectToApp's own doc comment) —
// this is the URL that needs to sit in Supabase's Redirect URLs allow-list,
// not any frontend URL directly.
router.get('/redirect', redirectToApp);

export default router;
