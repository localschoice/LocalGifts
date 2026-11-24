// Writes a Y4M video file showing one QR code, for Chromium's fake camera (--use-file-for-fake-video-capture). No ffmpeg needed.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../../BACKEND/package.json', import.meta.url));
const QRCode = require('qrcode');

export function writeQrY4m(text, out, { width = 640, height = 480, frames = 10 } = {}) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = qr.modules.size;
  const scale = Math.floor((Math.min(width, height) * 0.8) / (n + 8));
  const size = (n + 8) * scale;
  const ox = Math.floor((width - size) / 2) + 4 * scale;
  const oy = Math.floor((height - size) / 2) + 4 * scale;
  const y = Buffer.alloc(width * height, 235);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!qr.modules.get(r, c)) continue;
    for (let dy = 0; dy < scale; dy++) y.fill(16, (oy + r * scale + dy) * width + ox + c * scale, (oy + r * scale + dy) * width + ox + (c + 1) * scale);
  }
  const uv = Buffer.alloc((width / 2) * (height / 2) * 2, 128);
  const parts = [Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420jpeg\n`)];
  for (let i = 0; i < frames; i++) parts.push(Buffer.from('FRAME\n'), y, uv);
  writeFileSync(out, Buffer.concat(parts));
  return out;
}
