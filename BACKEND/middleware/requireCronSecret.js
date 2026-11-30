/**
 * middleware/requireCronSecret.js
 *
 * Gates the /api/cron/* endpoints that Vercel Cron Jobs hit (see
 * ../vercel.json). Vercel automatically sends `Authorization: Bearer
 * $CRON_SECRET` on requests it triggers when the CRON_SECRET env var is set
 * on the project — see https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs.
 *
 * If CRON_SECRET isn't configured, the routes are refused rather than left
 * open, so a missing env var fails closed instead of exposing an
 * unauthenticated trigger endpoint.
 */
export function requireCronSecret(req, res, next) {
  const secret = process.env.CRON_SECRET;
  // DB_CRON_SECRET: the Supabase pg_cron trigger (migration 257) that runs the 5-minute jobs, which Vercel Cron can only run daily.
  const dbSecret = process.env.DB_CRON_SECRET;
  if (!secret && !dbSecret) {
    return res.status(500).json({ status: "error", message: "CRON_SECRET is not configured" });
  }

  const header = req.get("authorization") || "";
  const allowed = [secret, dbSecret].filter(Boolean).map((s) => `Bearer ${s}`);
  if (!allowed.includes(header)) {
    return res.status(401).json({ status: "error", message: "Unauthorized" });
  }

  next();
}
