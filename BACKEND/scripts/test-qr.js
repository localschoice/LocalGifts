/**
 * scripts/test-qr.js
 *
 * Developer test script — generates a QR code PNG for a given pass_id
 * and writes it to disk so you can open and scan it to verify the encoded URL.
 *
 * Usage:
 *   node scripts/test-qr.js <pass_id>
 *
 * Example:
 *   node scripts/test-qr.js AkcMIfwORHGz
 *
 * Output:
 *   Opens-ready PNG written to: tmp/test-qr.png
 */

import 'dotenv/config';
import fs from 'fs/promises';
import path from 'path';
import { generateQRBuffer } from '../lib/qr.js';

// ─── CLI Argument ─────────────────────────────────────────────────────────────

const passId = process.argv[2];

if (!passId) {
  console.error('❌  Error: pass_id argument is required.');
  console.error('   Usage: node scripts/test-qr.js <pass_id>');
  process.exit(1);
}

// ─── Test ─────────────────────────────────────────────────────────────────────

async function testQR() {
  // Write to a project-local tmp/ dir (works on Windows too, unlike /tmp)
  const outDir = path.resolve('tmp');
  const outPath = path.join(outDir, 'test-qr.png');

  await fs.mkdir(outDir, { recursive: true });

  const buffer = await generateQRBuffer(passId);
  await fs.writeFile(outPath, buffer);

  const validationUrl = `${process.env.APP_URL}/validate/${passId}`;

  const divider = '─'.repeat(50);
  console.log('');
  console.log('✅  QR code generated');
  console.log(divider);
  console.log(`pass_id:          ${passId}`);
  console.log(`encoded URL:      ${validationUrl}`);
  console.log(`output file:      ${outPath}`);
  console.log(divider);
  console.log('Open the PNG and scan it — it should resolve to the URL above.');
  console.log('');
}

testQR().catch((err) => {
  console.error('❌  Error generating QR:', err.message);
  process.exit(1);
});
