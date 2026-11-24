/**
 * Quick test: generate a QR, upload to Supabase, send email.
 * Run: node --env-file=.env scripts/test-email-qr.js
 */

import { createClient } from '@supabase/supabase-js';
import QRCode from 'qrcode';
import { Resend } from 'resend';

const SUPABASE_URL             = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const RESEND_API_KEY           = process.env.RESEND_API_KEY;
const RESEND_SENDER_EMAIL      = process.env.RESEND_SENDER_EMAIL || 'Support@papertopixel.co';

const TEST_PASS_ID = 'test-qr-12345';
const TO_EMAIL     = 'syedmuhammadalishah567@gmail.com';

async function run() {
  console.log('1. Generating QR code buffer...');
  const validationUrl = `https://locals-choice.vercel.app/validate/${TEST_PASS_ID}`;
  const qrBuffer = await QRCode.toBuffer(validationUrl, {
    type: 'png',
    width: 400,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
  console.log(`   QR encodes: ${validationUrl}`);

  console.log('2. Uploading QR to Supabase Storage (qr-codes bucket)...');
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const path = `qr/${TEST_PASS_ID}.png`;

  const { error: uploadError } = await supabase.storage
    .from('location-images')
    .upload(path, qrBuffer, { contentType: 'image/png', upsert: true });

  if (uploadError) {
    console.error('   Upload failed:', uploadError.message);
    process.exit(1);
  }

  const { data: urlData } = supabase.storage.from('location-images').getPublicUrl(path);
  const qrPublicUrl = urlData.publicUrl;
  console.log(`   Public URL: ${qrPublicUrl}`);

  console.log('3. Sending test email via Resend...');
  const resend = new Resend(RESEND_API_KEY);

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8" /></head>
<body style="font-family:Arial,sans-serif;background:#f4f4f5;padding:40px 0;">
  <div style="max-width:500px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08);">
    <div style="background:linear-gradient(135deg,#1a1a2e,#0f3460);padding:32px 40px;text-align:center;">
      <h1 style="margin:0;color:#fff;font-size:22px;">Locals Choice</h1>
      <p style="margin:6px 0 0;color:#a1a1aa;font-size:13px;">QR Code Test Email</p>
    </div>
    <div style="padding:36px 40px;text-align:center;">
      <p style="font-size:16px;color:#333;margin:0 0 24px;">
        This is a test email to verify the QR code renders correctly.
      </p>
      <img src="${qrPublicUrl}" alt="Test QR Code"
        style="width:200px;height:200px;border-radius:8px;border:1px solid #e4e4e7;" />
      <p style="font-size:13px;color:#71717a;margin:16px 0 0;">
        📱 Scan this QR to test validation
      </p>
      <p style="font-size:11px;color:#a1a1aa;margin:8px 0 0;">
        URL encoded: ${validationUrl}
      </p>
    </div>
    <div style="text-align:center;font-size:12px;color:#a1a1aa;padding:0 40px 28px;">
      Locals Choice — Test
    </div>
  </div>
</body>
</html>`;

  const { data, error: sendError } = await resend.emails.send({
    from: `"Locals Choice" <${RESEND_SENDER_EMAIL}>`,
    to:   TO_EMAIL,
    subject: 'Locals Choice — QR Code Test Email',
    html,
  });

  if (sendError) {
    console.error('   Send failed:', sendError.message);
    process.exit(1);
  }

  console.log(`   Email sent! Message ID: ${data.id}`);
  console.log(`\n✅ Done. Check ${TO_EMAIL} for the test email.`);
}

run().catch(err => { console.error('Error:', err.message); process.exit(1); });
