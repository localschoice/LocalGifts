import { z } from 'zod';

/**
 * TASK 22, Part 1 — customer app's own auth schemas. Deliberately a
 * separate file from src/lib/validations/auth.ts (the merchant app's own
 * loginSchema/signupSchema — that one's signupSchema requires
 * `businessName`, meaningless for a customer). `password` minimum matches
 * the real backend's own check exactly (`customer.auth.controller.js:
 * password.length < 8`, TASK 17/20-confirmed) — not a made-up client-side
 * number.
 */
export const customerLoginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const customerSignupSchema = z
  .object({
    name: z.string().min(1, 'Name is required'),
    email: z.string().email('Invalid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
    // Client doc "LG - Review" point 4 — the account's primary language,
    // picked at sign-up (LanguageField, sign-up/page.js). Explicit enum,
    // not a free string, so an unrecognized value never silently passes
    // zod's default "strip unknown keys" and reaches the API as `undefined`.
    locale: z.enum(['en', 'nl']),
    // Pre-launch QA fix (point 49) — required, not just present; also
    // re-validated server-side (customer.auth.controller.js) since a
    // client-side-only check can't be trusted as the real enforcement.
    termsAccepted: z.boolean().refine((v) => v === true, { message: 'You must agree to the Terms and Privacy Policy' }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

// TASK 35 (Phase 8, Merchant Self-Registration) — step 2b of the reworked
// /sign-up flow. `category`'s real, valid options are no longer a
// hardcoded list here — direct user correction (2026-09-07): read the
// real, admin-managed category list from `GET /api/categories`
// (`categoriesApi.list()`, services/api.ts) instead, the same list
// `business.auth.controller.js:register` now validates against
// server-side (the real enforcement — this schema just needs SOME string,
// not a fixed enum, since the valid set is fetched at runtime, not known
// at build time).
export const businessSignupSchema = z
  .object({
    ownerName: z.string().min(1, 'Your name is required'),
    email: z.string().email('Invalid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
    businessName: z.string().min(1, 'Business name is required'),
    // Set together by AddressMapPicker.jsx (direct user request,
    // 2026-09-07 — a real Leaflet map picker, not a plain text input) —
    // `lat`/`lng` are only ever non-null once the picker has a real,
    // user-confirmed point (a search result, a map click, or a marker
    // drag); typing over the address text without re-picking clears them
    // back to null, so a submitted `lat`/`lng` always corresponds to the
    // address text actually being submitted alongside it.
    address: z.string().optional(),
    lat: z.number().nullable().optional(),
    lng: z.number().nullable().optional(),
    // Google listing chosen in the address picker (a business suggestion) - drives the Store Page Google rating.
    googlePlaceId: z.string().nullable().optional(),
    phone: z.string().optional(),
    // Client doc "LG - Review" point 4 — same reasoning as
    // customerSignupSchema's own `locale` field above.
    locale: z.enum(['en', 'nl']),
    // Pre-launch QA fix (point 49) — same requirement/re-validation
    // reasoning as customerSignupSchema above.
    termsAccepted: z.boolean().refine((v) => v === true, { message: 'You must agree to the Terms and Privacy Policy' }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const customerForgotPasswordSchema = z.object({
  email: z.string().email('Invalid email address'),
});

// TASK 31 — Reset Password (mock 048). Same confirm-match shape as
// customerSignupSchema above, not reinvented.
export const customerResetPasswordSchema = z
  .object({
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
