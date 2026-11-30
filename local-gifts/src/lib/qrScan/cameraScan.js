/**
 * Camera + QR decoding for the staff scanner (Additional tasks #2, 30 Nov 2026), framework-free so the browser checks can load it as is.
 *
 * Why not html5-qrcode's own camera loop any more: it asks the camera for nothing but a facing mode (browsers then deliver 640x480),
 * and it decodes a canvas the size of the on-screen box (about 240 css px), so the video is shrunk to a quarter before decoding. A QR
 * on a customer's phone screen held at a normal distance ends up at 1-2 px per module and never reads, while the phone's own camera
 * app reads it at once. Measured with a realistic fake camera (scripts/lib/fakeQrCamera.mjs): the old loop only read a QR that filled
 * 45% or more of the picture. It also forced a square aspect ratio through applyConstraints (unreliable on iOS) and placed its scan
 * box relative to the full video height while the square frame crops a portrait video, so the box and the visible view disagreed.
 *
 * Here: the camera is asked for HD (falling back to plain constraints when a device refuses), the video fills the square frame
 * (object-fit cover), and each pass decodes the VISIBLE square at camera resolution, alternating with a zoomed centre crop for a
 * small QR. Decoders: the browser's BarcodeDetector where it really supports QR (Android Chrome), and the ZXing decoder html5-qrcode
 * already ships (iOS Safari has no BarcodeDetector) with TRY_HARDER on.
 */
import * as ZXing from 'html5-qrcode/third_party/zxing-js.umd';

const FULL_SIDE = 720; // the whole visible square is decoded at up to this many px
const CENTRE_PART = 0.55; // the zoomed pass: the middle 55% of the visible square, at camera resolution
const CENTRE_SIDE = 640;

const CONSTRAINT_STEPS = [
  { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
  { facingMode: { ideal: 'environment' } },
  true,
];

/** 'https' | 'permission' | 'unavailable' for a camera start failure. */
export function cameraErrorReason(err) {
  if (typeof window !== 'undefined' && !window.isSecureContext) return 'https';
  const text = `${err?.name ?? ''} ${err?.message ?? err ?? ''}`.toLowerCase();
  return /permission|notallowed|denied|security/.test(text) ? 'permission' : 'unavailable';
}

/**
 * Opens the back camera and plays it in `video` (unless `isCurrent()` says a newer start took over meanwhile). Resolves with the MediaStream once frames have real dimensions. A refused
 * permission is final; any other refusal (a device that cannot do HD, an overconstrained facing mode) tries the next, plainer step.
 */
export async function openCamera(video, isCurrent = () => true) {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('getUserMedia unavailable'), { name: 'NotSupportedError' });
  let stream = null;
  let lastError = null;
  for (const videoConstraints of CONSTRAINT_STEPS) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
      break;
    } catch (err) {
      lastError = err;
      if (cameraErrorReason(err) !== 'unavailable') throw err;
    }
  }
  if (!stream) throw lastError ?? new Error('camera unavailable');
  // A newer start (React re-ran the effect, Try again) owns the video element now: never attach this older stream to it.
  if (!isCurrent()) {
    stopStream(stream);
    throw Object.assign(new Error('camera start superseded'), { name: 'AbortError' });
  }
  // iOS Safari only plays a camera stream inline when the element is muted and inline before the stream is attached.
  video.muted = true;
  video.setAttribute('muted', '');
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('autoplay', '');
  video.srcObject = stream;
  try {
    await video.play();
  } catch {
    /* autoplay of a muted inline stream is allowed; a rejected play() (interrupted by a re-render) is retried by the frame wait */
  }
  await waitForFrames(video);
  return stream;
}

function waitForFrames(video) {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) return resolve();
      if (video.paused) video.play().catch(() => {});
      if (Date.now() - started > 8000) return resolve(); // the scan loop simply finds nothing to read; the caller can retry
      setTimeout(check, 100);
    };
    check();
  });
}

export function stopStream(stream) {
  try {
    stream?.getTracks().forEach((t) => t.stop());
  } catch {
    /* already stopped */
  }
}

async function nativeDetector() {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
  try {
    const formats = await window.BarcodeDetector.getSupportedFormats?.();
    if (Array.isArray(formats) && !formats.includes('qr_code')) return null;
    return new window.BarcodeDetector({ formats: ['qr_code'] });
  } catch {
    return null;
  }
}

/**
 * A decoder bound to one video element. `decodeOnce()` reads one frame and resolves with the QR text, or null when none is readable.
 */
export async function createFrameDecoder(video) {
  const detector = await nativeDetector();
  const reader = new ZXing.QRCodeReader();
  const hints = new Map([[ZXing.DecodeHintType.TRY_HARDER, true]]);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let pass = 0;
  let zxingPass = 0;

  // The part of the video the user sees: object-fit cover in a square frame shows the centred square of the shorter side.
  const visibleSquare = () => {
    const w = video.videoWidth;
    const h = video.videoHeight;
    const side = Math.min(w, h);
    return { x: (w - side) / 2, y: (h - side) / 2, side };
  };

  const draw = (part, maxSide) => {
    const sq = visibleSquare();
    const side = sq.side * part;
    const out = Math.max(1, Math.round(Math.min(side, maxSide)));
    if (canvas.width !== out) {
      canvas.width = out;
      canvas.height = out;
    }
    ctx.drawImage(video, sq.x + (sq.side - side) / 2, sq.y + (sq.side - side) / 2, side, side, 0, 0, out, out);
  };

  const zxing = () => {
    try {
      const source = new ZXing.HTMLCanvasElementLuminanceSource(canvas);
      return reader.decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(source)), hints)?.getText() ?? null;
    } catch {
      return null; // NotFound / Checksum / Format: nothing readable in this frame
    } finally {
      reader.reset();
    }
  };

  return {
    native: !!detector,
    async decodeOnce() {
      if (!video.videoWidth || !video.videoHeight || video.readyState < 2) return null;
      pass += 1;
      if (detector) {
        try {
          draw(1, FULL_SIDE);
          const found = await detector.detect(canvas);
          const text = found?.find((b) => b.rawValue)?.rawValue;
          if (text) return text;
        } catch {
          /* fall through to ZXing */
        }
        if (pass % 2) return null; // with a native detector ZXing runs every other pass only (battery)
      }
      // ZXing: the whole visible square, then (next pass) the zoomed centre for a QR that fills only a small part of the view.
      zxingPass += 1;
      if (zxingPass % 2) draw(1, FULL_SIDE);
      else draw(CENTRE_PART, CENTRE_SIDE);
      return zxing();
    },
  };
}
