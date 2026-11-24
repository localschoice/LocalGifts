#!/bin/bash
OUT="$1"
: > "$OUT"
run() { name="$1"; shift; echo "=== $name" >> "$OUT"; ( timeout 280 "$@" 2>&1 | grep -E "passed|FAIL|failed|# pass|# fail|Error:" | tail -6 ) >> "$OUT"; echo "exit:$?" >> "$OUT"; }
run unit-all node --test __tests__/
for t in checkout-intent checkout-thank-you delivery-methods idempotency lg-webhook sales-delivery given-actions my-gift-detail reveal-states discover wrapped wrapped-stories wrapped-admin give3-taxonomy give3-match give3-admin matching-center; do
  run "smoke-$t" node scripts/smoke-test-$t.js
done
run verify-wrapped-flow node scripts/verify-wrapped-flow.mjs
run verify-wrapped-recipient-states node scripts/verify-wrapped-recipient-states.mjs
echo "=== DONE" >> "$OUT"
