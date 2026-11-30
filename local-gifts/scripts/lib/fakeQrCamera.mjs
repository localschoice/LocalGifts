// A fake phone camera for the scanner checks that works in every engine (Chromium, Firefox, WebKit): getUserMedia is replaced by a
// canvas stream that films a phone screen showing a real QR code. Unlike Chromium's file camera (scripts/lib/qrY4m.mjs), the scene is
// realistic: the QR fills only part of the frame, the picture is soft and noisy, the stream can be portrait (a phone held upright)
// and it follows the requested resolution the way a real camera does (no width/height asked = 640x480, the browser default).
//   await ctx.addInitScript(fakeQrCameraScript, fakeQrCameraOptions(text, { fraction: 0.3, portrait: true }));
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../../BACKEND/package.json', import.meta.url));
const QRCode = require('qrcode');

export function fakeQrCameraOptions(text, opts = {}) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = qr.modules.size;
  const rows = [];
  for (let r = 0; r < n; r++) {
    let row = '';
    for (let c = 0; c < n; c++) row += qr.modules.get(r, c) ? '1' : '0';
    rows.push(row);
  }
  return { rows, fraction: 0.3, portrait: true, blur: 1, offsetX: 0, offsetY: 0, rotate: 0, ...opts };
}

// Options: rows (QR modules), fraction (QR side / shorter frame side), portrait, blur, offsetX/offsetY, rotate (degrees), maxLong
// (a camera without HD), deny / denyFirst (permission refused, always or only the first time).
// Runs in the page (addInitScript). Exposes window.__fakeCamera = { requests: [...constraints], size: [w, h] } for the checks.
export function fakeQrCameraScript(o) {
  const state = { requests: [], size: null, frames: 0 };
  window.__fakeCamera = state;
  const md = navigator.mediaDevices || {};
  if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: md, configurable: true });
  const pick = (v) => (v == null ? null : typeof v === 'number' ? v : v.exact ?? v.ideal ?? v.max ?? v.min ?? null);
  md.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'fake-back', label: 'Back Camera', groupId: 'g' }];
  md.getUserMedia = async (constraints) => {
    state.requests.push(JSON.parse(JSON.stringify(constraints ?? {})));
    if (o.deny || (o.denyFirst && state.requests.length === 1)) throw new DOMException('Permission denied', 'NotAllowedError');
    const v = constraints?.video || {};
    const askW = pick(v.width); const askH = pick(v.height);
    // A phone camera delivers 640x480 unless more is asked; HD when the page asks for it.
    let long = 640; let short = 480;
    if (Math.max(askW || 0, askH || 0) >= 1280) { long = 1280; short = 720; }
    if (Math.max(askW || 0, askH || 0) >= 1920) { long = 1920; short = 1080; }
    if (o.maxLong && long > o.maxLong) { long = o.maxLong; short = Math.round((o.maxLong * 3) / 4); } // a camera that cannot do HD
    const [w, h] = o.portrait ? [short, long] : [long, short];
    state.size = [w, h];
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const n = o.rows.length;
    // The QR as the phone screen shows it, drawn small first and scaled up = a slightly soft camera picture.
    const qrSide = Math.round(Math.min(w, h) * o.fraction);
    const soft = document.createElement('canvas');
    const softSide = Math.max(n + 8, Math.round(qrSide / (1 + o.blur)));
    soft.width = softSide; soft.height = softSide;
    const sctx = soft.getContext('2d');
    sctx.fillStyle = '#dcdcdc'; sctx.fillRect(0, 0, softSide, softSide);
    const cell = softSide / (n + 8);
    sctx.fillStyle = '#2a2a2a';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (o.rows[r][c] === '1') sctx.fillRect((c + 4) * cell, (r + 4) * cell, cell + 0.5, cell + 0.5);
    }
    let t = 0;
    const draw = () => {
      t += 1; state.frames += 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#6b6158'; ctx.fillRect(0, 0, w, h); // a table under the phone
      const cx = w / 2 + o.offsetX * w + Math.sin(t / 3) * 2; // hand shake
      const cy = h / 2 + o.offsetY * h + Math.cos(t / 4) * 2;
      ctx.translate(cx, cy); ctx.rotate((o.rotate * Math.PI) / 180);
      ctx.fillStyle = '#1b1b1b'; ctx.fillRect(-qrSide * 0.75, -qrSide * 1.3, qrSide * 1.5, qrSide * 2.6); // the phone body
      ctx.fillStyle = '#f2ece4'; ctx.fillRect(-qrSide * 0.68, -qrSide * 1.2, qrSide * 1.36, qrSide * 2.4); // its screen (voucher back)
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(soft, -qrSide / 2, -qrSide / 2, qrSide, qrSide);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < 300; i++) { // sensor noise
        ctx.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)';
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    };
    draw();
    const timer = setInterval(draw, 66);
    const stream = canvas.captureStream(15);
    const track = stream.getVideoTracks()[0];
    const stop = track.stop.bind(track);
    track.stop = () => { clearInterval(timer); stop(); };
    // A canvas track ignores camera constraints; a real camera accepts the common ones, so answer like one.
    track.applyConstraints = async () => {};
    track.getCapabilities = () => ({ facingMode: ['environment'], width: { min: 1, max: 1920 }, height: { min: 1, max: 1920 } });
    const realSettings = track.getSettings?.bind(track);
    track.getSettings = () => ({ ...(realSettings ? realSettings() : {}), width: w, height: h, facingMode: 'environment', deviceId: 'fake-back' });
    return stream;
  };
}
