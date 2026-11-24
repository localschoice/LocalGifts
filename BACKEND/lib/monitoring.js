/**
 * lib/monitoring.js
 *
 * Pre-launch QA fix (point 50, "Monitoring") — this project had NO error
 * tracking, no alerting, and no crash handlers anywhere (confirmed by a
 * direct repo-wide search, logged as docs/KNOWN_ISSUES.md #35): every
 * failure — including payment/webhook/email failures seen live and
 * repeatedly throughout this project's own test runs — was a plain
 * console.error line, invisible unless someone happened to be tailing
 * server logs at that exact moment.
 *
 * Both real destinations below are OPTIONAL and degrade gracefully to
 * console-only logging when not configured — this file must never crash
 * the app or block a request over a missing/misconfigured monitoring
 * credential; observability tooling failing must never take down the
 * feature it's observing.
 *   - Sentry: enabled when SENTRY_DSN is set.
 *   - Slack alert webhook: enabled when SLACK_ALERT_WEBHOOK_URL is set.
 */

import * as Sentry from '@sentry/node';

const SENTRY_ENABLED = !!process.env.SENTRY_DSN;
const SLACK_ENABLED = !!process.env.SLACK_ALERT_WEBHOOK_URL;

export function initMonitoring() {
  if (SENTRY_ENABLED) {
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV || 'development',
      tracesSampleRate: 0, // error tracking only — no performance/APM sampling, keep this addition minimal and focused
    });
    console.log('[monitoring] Sentry initialized');
  } else {
    console.log('[monitoring] SENTRY_DSN not set — Sentry disabled, console-only error logging');
  }
  if (!SLACK_ENABLED) {
    console.log('[monitoring] SLACK_ALERT_WEBHOOK_URL not set — critical-failure Slack alerts disabled, console-only');
  }
}

/**
 * CATEGORY is the checklist's own vocabulary (payment/webhook/email/payout/
 * server) — kept as a fixed, small set so alerts stay scannable, not a
 * free-text label that drifts over time.
 */
export const FAILURE_CATEGORY = {
  PAYMENT: 'payment',
  WEBHOOK: 'webhook',
  EMAIL:   'email',
  PAYOUT:  'payout',
  SERVER:  'server',
};

/**
 * The one function every critical failure path should call instead of a
 * bare console.error. Always logs to the console first (so nothing is
 * lost even if both real destinations are unset or themselves fail), then
 * best-effort forwards to Sentry and Slack — never throws, never awaited
 * by its caller for anything beyond "did the console line get written."
 *
 * @param {string} category - one of FAILURE_CATEGORY
 * @param {string} message - short, human-readable summary
 * @param {object} [context] - extra structured detail (ids, error message, etc.)
 */
export function captureCriticalFailure(category, message, context = {}) {
  const line = `[CRITICAL:${category}] ${message}`;
  console.error(line, context);

  if (SENTRY_ENABLED) {
    try {
      Sentry.captureMessage(line, { level: 'error', extra: context, tags: { category } });
    } catch (err) {
      console.error('[monitoring] Sentry capture itself failed (non-fatal):', err.message);
    }
  }

  if (SLACK_ENABLED) {
    // Fire-and-forget — an alert-delivery failure must never block or
    // throw into the caller's own real request-handling path.
    postSlackAlert(line, context).catch((err) => {
      console.error('[monitoring] Slack alert itself failed (non-fatal):', err.message);
    });
  }
}

async function postSlackAlert(line, context) {
  const contextLines = Object.entries(context)
    .slice(0, 10) // keep the message bounded — this is an alert, not a full dump
    .map(([k, v]) => `• *${k}*: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join('\n');
  const text = contextLines ? `${line}\n${contextLines}` : line;

  const res = await fetch(process.env.SLACK_ALERT_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(`Slack webhook responded ${res.status}`);
}
