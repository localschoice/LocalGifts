/**
 * Gift Reveal V10: the "View Gift Reveal" link on My Gift Detail is only for the recipient of a gift from someone else.
 * Run: node --test __tests__/lg.myGiftRevealPath.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { revealPathForViewer } from '../lib/revealPath.js';

const ME = 'cust-me';
const OTHER = 'cust-other';
const base = { is_gift: true, buyer_profile_id: OTHER, recipient_profile_id: ME, secure_token: 'tok_abc123' };

test('recipient of a gift from someone else gets the replay link', () => {
  assert.equal(revealPathForViewer(base, ME), '/gifts/reveal/tok_abc123?replay=1');
});

test('the buyer (Given view) never gets the link', () => {
  assert.equal(revealPathForViewer(base, OTHER), null);
});

test('a self-purchase never gets the link', () => {
  assert.equal(revealPathForViewer({ ...base, is_gift: false, buyer_profile_id: ME, recipient_profile_id: null }, ME), null);
  assert.equal(revealPathForViewer({ ...base, is_gift: false }, ME), null);
});

test('a gift the buyer sent to their own account is treated as theirs, not received', () => {
  assert.equal(revealPathForViewer({ ...base, buyer_profile_id: ME }, ME), null);
});

test('not yet claimed (no recipient profile), no token, or no viewer: no link', () => {
  assert.equal(revealPathForViewer({ ...base, recipient_profile_id: null }, ME), null);
  assert.equal(revealPathForViewer({ ...base, secure_token: null }, ME), null);
  assert.equal(revealPathForViewer(base, null), null);
  assert.equal(revealPathForViewer(null, ME), null);
});

test('the token is URL-encoded', () => {
  assert.equal(revealPathForViewer({ ...base, secure_token: 'a/b c' }, ME), '/gifts/reveal/a%2Fb%20c?replay=1');
});
