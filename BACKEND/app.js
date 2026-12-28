import createError from "http-errors";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import logger from "morgan";
import { initMonitoring, captureCriticalFailure, FAILURE_CATEGORY } from "./lib/monitoring.js";
import supabaseAdmin from "./config/supabaseAdmin.js";
import { isAllowedOrigin, securityHeaders } from "./lib/httpSecurity.js";

// Pre-launch QA fix (point 50, "Monitoring") — see lib/monitoring.js's own
// doc comment. Initialized as early as possible in the process lifetime,
// before any route/middleware is registered.
initMonitoring();

// A crash reaching either of these previously meant total silence — no
// Sentry, no alert, nothing but whatever the process manager's own stdout
// capture happened to retain. `process.exit(1)` after capture: Node's own
// guidance for unhandledRejection/uncaughtException is not to keep running
// in a now-possibly-corrupted state — the process manager (systemd/pm2/the
// hosting platform) is expected to restart it, same as before this fix,
// just with the failure now actually visible first.
process.on("unhandledRejection", (reason) => {
  captureCriticalFailure(FAILURE_CATEGORY.SERVER, "Unhandled promise rejection", {
    error: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack : undefined,
  });
});
process.on("uncaughtException", (err) => {
  captureCriticalFailure(FAILURE_CATEGORY.SERVER, "Uncaught exception", { error: err.message, stack: err.stack });
  process.exit(1);
});

import indexRouter from "./routes/index.js";
import usersRouter from "./routes/users.js";
import adminRouter from "./routes/admin.js";
import locationsRouter from "./routes/locations.js";
import cartRouter from "./routes/cart.js";
import ordersRouter from "./routes/orders.js";
import contactRouter from "./routes/contact.js";
import inquiryRouter from "./routes/inquiry.js";
import authRouter from "./routes/auth.js";
import passRouter from "./routes/pass.js";
import customerRouter from "./routes/customer.js";
import validateRouter from "./routes/validate.js";
import checkoutRouter from "./routes/checkout.js";
import webhookRouter from "./routes/webhook.js";
import partnerRouter from "./routes/partner.js";
import partnerDashboardRouter from "./routes/partner.dashboard.js";
import businessRouter from "./routes/business.js";
import cmsRouter from "./routes/cms.js";
import featuredLocationRouter from "./routes/featured-location.js";
import featuredDealsRouter from "./routes/featured-deals.js";
import benefitsRouter from "./routes/benefits.js";
import areasRouter from "./routes/areas.js";
import categoriesRouter from "./routes/categories.js";
import scanRouter from "./routes/scan.js";
import claimRouter from "./routes/claim.js";
import likesRouter from "./routes/likes.js";
import vendorClaimsRouter from "./routes/vendor.claims.js";
import placeTipRouter from "./routes/place-tip.js";
import initiativeTipRouter from "./routes/initiative-tip.js";
import activityRouter from "./routes/activity.js";
import lgRouter from "./routes/lg.js";
import selectedRouter from "./routes/selected.js";
import lgCustomerRouter from "./routes/lg.customer.js";
import lgScanRouter from "./routes/lg.scan.js";
import lgCmsRouter from "./routes/lg.cms.routes.js";
import lgKidsChildRouter from "./routes/lg.kidsChild.js";
import { kidsViewerContext } from "./middleware/kidsViewerContext.js";
import cronRouter from "./routes/cron.js";
import geocodeRouter from "./routes/geocode.js";

const app = express();
app.disable("x-powered-by");

// Trust the first proxy hop so req.secure reflects the client-facing protocol
// (TLS is terminated at the load balancer / CDN, not at this process)
app.set("trust proxy", 1);

// Standard security headers on every response, and the CORS origin rule (lib/httpSecurity.js).
app.use(securityHeaders);
const ALLOW_LOCAL_ORIGINS = process.env.VERCEL_ENV !== "production";

app.use(
  cors({
    origin: (origin, callback) => {
      const allowed = [
        process.env.FRONTEND_URL,
        process.env.APP_URL,
        process.env.ADMIN_APP_URL,
        process.env.LG_FRONTEND_URL,
        process.env.LG_BUSINESS_APP_URL,
        // Extra allowed origins (comma-separated), e.g. when the apps are hosted under other addresses.
        ...String(process.env.CORS_ORIGINS ?? "").split(",").map((o) => o.trim()),
        "https://hiddenlocals.vercel.app",
        "https://locals-choice.vercel.app",
        "https://locals-choice-admin.vercel.app",
        "https://local-gifts.vercel.app",
      ].filter(Boolean);
      if (isAllowedOrigin(origin, { allowed, allowLocal: ALLOW_LOCAL_ORIGINS })) {
        callback(null, true);
      } else {
        console.warn(`[CORS] Blocked origin: ${origin}`);
        const err = new Error("Not allowed by CORS");
        err.status = 403;
        callback(err);
      }
    },
    credentials: true,
  }),
);

// TASK 34, SEC-01 fix (2026-09-06) — a real, live-confirmed finding, not
// theoretical: morgan("dev")'s default `:url` token prints `req.originalUrl`
// verbatim, and several real routes carry a genuine credential as a URL
// PATH segment, not a query param — `GET /api/lg/reveal/:secure_token`
// (opened on every real customer's gift-received email click),
// `/api/lg/reviews/:review_token`, `/api/lg/scan/location/:scan_token[/gift/:gift_id_public]`,
// `/api/claim/location/:scan_token`, `/api/scan/location/:scan_token`,
// `/api/pass/:token`. Confirmed live before fixing: a real request to
// `/api/lg/reveal/<secure_token>` printed the full 64-hex token to this
// server's own stdout. Spec §4/§16: "Gift secure_token/QR/code are
// credentials and must never appear in logs or analytics." A custom morgan
// token below redacts the credential segment specifically on these known
// routes — normal entity ids (gift/location/payment ids etc., not secrets)
// on every other route are still logged unchanged, unaffected.
const SENSITIVE_URL_PATTERNS = [
  /(\/api\/lg\/reveal\/)([^/?]+)/,
  /(\/api\/lg\/reviews\/)([^/?]+)/,
  /(\/api\/lg\/scan\/location\/)([^/?]+)/,
  /(\/api\/claim\/location\/)([^/?]+)/,
  /(\/api\/scan\/location\/)([^/?]+)/,
  /(\/api\/pass\/)([^/?]+)/,
  /(\/selected\/)([^/?]+)/,
];
logger.token("redacted-url", (req) => {
  let url = req.originalUrl || req.url;
  for (const pattern of SENSITIVE_URL_PATTERNS) {
    url = url.replace(pattern, (_match, prefix) => `${prefix}[REDACTED]`);
  }
  // lg.scan.js's own gift-lookup route also carries gift_id_public (the
  // customer's human-readable secret code) as a SECOND path segment after
  // the already-redacted scan_token.
  url = url.replace(/(\/gift\/)([^/?]+)/, (_match, prefix) => `${prefix}[REDACTED]`);
  return url;
});
app.use(logger(":method :redacted-url :status :response-time ms - :res[content-length]"));
// Client report 2026-11-02 ("Admin panel keeps freezing") — a greppable
// warning for any request slower than SLOW_REQUEST_MS, so slowness shows up
// in Vercel's runtime logs (filter on "[slow-request]") without anyone having
// to reproduce it live. Same redacted URL as the access log above.
const SLOW_REQUEST_MS = Number(process.env.SLOW_REQUEST_MS) || 2000;
app.use((req, res, next) => {
  const start = process.hrtime.bigint();
  res.on("finish", () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    if (ms >= SLOW_REQUEST_MS) {
      console.warn(`[slow-request] ${req.method} ${logger["redacted-url"](req, res)} ${res.statusCode} ${Math.round(ms)}ms`);
    }
  });
  next();
});
// Pre-launch QA fix (point 22) — stashes the raw request body buffer on
// every request (cheap; a JSON body is already fully buffered by
// express.json() internally either way) so controllers/
// resendWebhook.controller.js can verify Resend's real Svix-scheme
// signature, which is computed over the exact raw bytes, not the
// re-serialized parsed object (whitespace/key-order could differ). Every
// other route is unaffected — this only adds an extra property to `req`.
app.use(express.json({ verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

// Pre-launch QA fix (point 50, "Monitoring") — a real health-check route
// for uptime monitoring (there was none before). Checks real DB
// connectivity, not just "the process is running" — a healthy Node
// process with a dead Supabase connection is NOT healthy for this app's
// purposes. Mounted before auth/body middleware matters, deliberately
// public (no auth) and side-effect-free (a cheap read-only query).
app.get("/health", async (req, res) => {
  try {
    const { error } = await supabaseAdmin.from("admin_users").select("id").limit(1);
    if (error) throw error;
    return res.status(200).json({ status: "ok", db: "ok", uptime_s: Math.round(process.uptime()) });
  } catch (err) {
    captureCriticalFailure(FAILURE_CATEGORY.SERVER, "Health check failed — DB unreachable", { error: err.message });
    return res.status(503).json({ status: "error", db: "unreachable" });
  }
});

app.use("/", indexRouter);
app.use("/users", usersRouter);
app.use("/api/admin", adminRouter);
app.use("/api/locations", locationsRouter);

// Cross-location cart list — badge count / "your open carts" (per-location
// cart CRUD is nested under /api/locations/:slug/cart above)
app.use("/api/cart", cartRouter);

// LC Order order-tracking detail — auth-gated, customer-scoped
app.use("/api/orders", ordersRouter);
app.use("/api/contact", contactRouter);
app.use("/api/inquiry", inquiryRouter);
app.use("/api/place-tips", placeTipRouter);
app.use("/api/initiative-tips", initiativeTipRouter);
app.use("/api/auth", authRouter);
app.use("/api/pass", passRouter);
app.use("/api/customer", customerRouter);

// Public QR validation endpoint — scanned by venue staff via QR code
app.use("/api/validate", validateRouter);

// Public scan-page support — location lookup for vendor scan pages
app.use("/api/scan", scanRouter);

// Customer benefit claims — public GET (location info), auth-gated POST (submit claim)
app.use("/api/claim", claimRouter);

// Vendor claim management — token-gated, no login required
app.use("/api/vendor/claims", vendorClaimsRouter);

// Customer likes (save/favorite) — auth-gated
app.use("/api/likes", likesRouter);

// Customer activity/notification feed — auth-gated
app.use("/api/activities", activityRouter);

// Public checkout — purchase funnel entry point
app.use("/api/checkout", checkoutRouter);

// Mollie webhook — called by Mollie servers after payment events
app.use("/api/webhook", webhookRouter);

// Private partner dashboard — token-gated, no login required
app.use("/api/partner/dashboard", partnerDashboardRouter);

// Public partner lookup — used by partner landing pages
app.use("/api/partner", partnerRouter);

// Business OS — partner invite acceptance / set-password (public)
app.use("/api/business", businessRouter);

// Public CMS content — frontend copy, no auth required
app.use("/api/cms", cmsRouter);

// Public featured location — homepage hero
app.use("/api/featured-location", featuredLocationRouter);

// Public featured deals — Exclusive deals section on Locations page
app.use("/api/featured-deals", featuredDealsRouter);

// Public benefits — homepage benefits grid, active across all locations
app.use("/api/benefits", benefitsRouter);

// Public areas — city/area list for homepage filtering
app.use("/api/areas", areasRouter);

// Public categories — main category / subcategory list
app.use("/api/categories", categoriesRouter);

// Localgifts — standalone gift product, public discovery/checkout/reveal.
// Reuses this same Express app + Mollie webhook rather than a separate
// service (see BACKEND/LOCALGIFTS_PLAN.md).
// Kids preview access (28 Dec 2026): records the viewer for Kids requests only; must run before every /api/lg router.
// LocalGifts Selected · Haarlem 30: personal invitation page + reply (business.localgifts.nl/selected/{token}, proxied by the app).
app.use("/selected", selectedRouter);
app.use("/api/lg", kidsViewerContext);
app.use("/api/lg", lgRouter);

// Localgifts CMS — public, unauthenticated (UI copy any guest must be able
// to render). Mounted BEFORE lgCustomerRouter deliberately, not just
// alphabetically: lgCustomerRouter below applies `router.use(requireCustomerAuth)`
// to its ENTIRE mount prefix (`/api/lg`), and Express runs a router's own
// top-level middleware for any request matching that prefix before it ever
// checks whether a specific route inside matches — so `/api/lg/cms` was
// silently 401-ing (found live, TASK 32R follow-up, 2026-09-06) despite
// `lg.cms.routes.js` itself having no auth requirement at all. Reordering
// this mount ahead of lgCustomerRouter is the actual fix — a narrower
// mount path (`/api/lg/cms` vs. `/api/lg`) does NOT protect against this on
// its own, since Express tries routers in registration order regardless of
// specificity.
app.use("/api/lg/cms", lgCmsRouter);

// Direct user bug fix (2026-09-15, found via a live E2E test sweep):
// SAME bug class as lgCmsRouter's own fix just above — `lgScanRouter` used
// to be mounted AFTER `lgCustomerRouter` (`/api/lg`), which runs a blanket
// `router.use(requireCustomerAuth)` at its own top. Since Express tries
// routers in REGISTRATION order regardless of path specificity, every
// request to `/api/lg/scan/*` (public, scan_token-secured — no customer
// auth at all) was matching `lgCustomerRouter` first and getting rejected
// with a 401 before Express ever reached `lgScanRouter`'s real route
// table. Confirmed live: this was completely breaking the real venue
// redemption flow in production. Moved ahead of `lgCustomerRouter`, same
// fix shape as the cms router comment above already documents.
app.use("/api/lg/scan", lgScanRouter);

// LocalGifts for Kids, phase 2: child-mode endpoints (X-LG-Child-Session token, no adult credential). Same ordering reason as the two
// routers above: it must come before lgCustomerRouter's blanket requireCustomerAuth.
app.use("/api/lg/kids/child", lgKidsChildRouter);

// Localgifts customer-authenticated routes — My Gifts, Given, received-gift
// claim (Phase 5, TASK 20). Mounted AFTER lgRouter so the existing public
// GET /api/lg/reveal/:secure_token is tried first for that path — this
// router's only overlapping path is the POST .../claim variant, a different
// method, so ordering here is a deliberate safety margin, not load-bearing.
app.use("/api/lg", lgCustomerRouter);

// Serverless cron triggers — invoked by Vercel Cron Jobs in place of the
// in-process node-cron schedules in jobs/index.js (see routes/cron.js)
app.use("/api/cron", cronRouter);

// Direct user request (2026-09-07) — a real Leaflet address picker for the
// business self-registration form. Public, no auth (needed pre-signup).
app.use("/api/geocode", geocodeRouter);

app.use(function (req, res, next) {
  next(createError(404));
});

app.use(function (err, req, res, next) {
  const status = err.status || 500;
  // Pre-launch QA fix (point 50, "Monitoring") — this handler previously
  // just responded, with no logging/capture at all; a genuinely unexpected
  // 5xx (a real bug, not an expected 4xx like validation/auth) was
  // invisible outside whatever the process's own stdout happened to
  // retain. 4xx errors (bad input, auth failures — expected, high-volume,
  // not actionable failures) are deliberately NOT captured here, or every
  // mistyped password would page someone.
  if (status >= 500) {
    captureCriticalFailure(FAILURE_CATEGORY.SERVER, `Unhandled request error: ${req.method} ${req.path}`, {
      error: err.message, stack: err.stack, status,
    });
  }
  res.status(status).json({
    status: "error",
    ...(status < 500 && typeof err.code === "string" ? { error: err.code } : {}),
    message: err.message,
  });
});

export default app;
