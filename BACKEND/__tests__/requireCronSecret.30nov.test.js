import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requireCronSecret } from '../middleware/requireCronSecret.js';

const run = (auth) => {
  let status = null; let nexted = false;
  const req = { get: (h) => (h.toLowerCase() === 'authorization' ? auth : undefined) };
  const res = { status(c) { status = c; return { json: () => {} }; } };
  requireCronSecret(req, res, () => { nexted = true; });
  return { status, nexted };
};

test('accepts CRON_SECRET and DB_CRON_SECRET, refuses others, fails closed without secrets', () => {
  const saved = { a: process.env.CRON_SECRET, b: process.env.DB_CRON_SECRET };
  try {
    process.env.CRON_SECRET = 'vercel-secret'; process.env.DB_CRON_SECRET = 'db-secret';
    assert.equal(run('Bearer vercel-secret').nexted, true);
    assert.equal(run('Bearer db-secret').nexted, true);
    assert.equal(run('Bearer nope').status, 401);
    assert.equal(run('').status, 401);
    delete process.env.DB_CRON_SECRET;
    assert.equal(run('Bearer db-secret').status, 401);
    delete process.env.CRON_SECRET;
    assert.equal(run('Bearer vercel-secret').status, 500);
    process.env.DB_CRON_SECRET = 'db-secret';
    assert.equal(run('Bearer db-secret').nexted, true);
  } finally {
    if (saved.a === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved.a;
    if (saved.b === undefined) delete process.env.DB_CRON_SECRET; else process.env.DB_CRON_SECRET = saved.b;
  }
});
