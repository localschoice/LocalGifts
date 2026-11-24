'use client';

/**
 * Camera QR scanning (rule 51) — `html5-qrcode`, the same library already
 * used for this exact purpose in `admin/` (LC Business OS's own
 * `src/app/business/lg/redeem/page.jsx`, a full-session-only precursor to
 * this task) — matched deliberately rather than picking a different
 * library, per the brief's own instruction to check for prior art first.
 * Camera start/stop lifecycle (including the generation-guard against
 * stop/start races and the direct-stream-track fallback stop on unmount)
 * is ported from that same file's hard-won handling, not re-derived from
 * scratch.
 *
 * On a decoded value, calls `onCode(code)` with the extracted
 * `gift_id_public` — the recipient's QR encodes a full
 * `.../redeem/<gift_id_public>` URL (`BACKEND/lib/qr.js`), not the bare
 * id, so this extracts the trailing path segment rather than trusting the
 * whole scanned string, same parsing the admin/ precedent and the public
 * customer-facing scan page both already use.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera } from 'lucide-react';

export function extractGiftIdPublic(input) {
  const text = input.trim();
  if (!text) return null;
  // The voucher QR holds `/gifts/redeem/<token>`. #70: a business may also be handed the recipient's Gift link
  // (`/gifts/reveal/<token>`); the staff check accepts that link's token too, so it never opens the recipient's page.
  const match = text.match(/\/redeem\/([^/?#]+)/) ?? text.match(/\/gifts\/reveal\/([^/?#]+)/);
  if (match) return match[1];
  // A typed Gift-code may carry the spaces of a copied "H4KM 9TQZ"; the server ignores spaces and dashes in a code.
  const compact = text.replace(/\s+/g, '');
  return /^[A-Za-z0-9_-]+$/.test(compact) ? compact : null;
}

const DEFAULT_LABELS = {
  pointCamera: 'Point the camera at the Gift QR code.',
  cameraHttps: 'The camera needs a secure connection (https).',
  cameraPermission: 'Allow camera access in your browser settings to scan a Gift QR code.',
  cameraUnavailable: "Couldn't start the camera. Try again, or enter the code below.",
  cameraRetry: 'Try again',
};

export function QrScanner({ onCode, active, labels: labelsIn }) {
  const labels = { ...DEFAULT_LABELS, ...labelsIn };
  const [cameraError, setCameraError] = useState(null);
  const scannerRef = useRef(null);
  const startPromiseRef = useRef(null);
  const processingRef = useRef(false);
  const generationRef = useRef(0);
  const pendingStopRef = useRef(Promise.resolve());
  const streamRef = useRef(null);

  const stopScanner = useCallback(() => {
    const s = scannerRef.current;
    const sp = startPromiseRef.current;
    scannerRef.current = null;
    startPromiseRef.current = null;

    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      try {
        stream.getTracks().forEach((t) => t.stop());
      } catch {
        /* already stopped */
      }
    }

    if (!s) return;
    pendingStopRef.current = (async () => {
      if (sp)
        try {
          await sp;
        } catch {
          /* start never resolved */
        }
      try {
        await s.stop();
      } catch {
        /* already stopped */
      }
      try {
        s.clear();
      } catch {
        /* nothing to clear */
      }
    })();
  }, []);

  const startScanner = useCallback(async () => {
    const gen = ++generationRef.current;
    setCameraError(null);
    await pendingStopRef.current;
    if (gen !== generationRef.current) return;

    processingRef.current = false;
    // #69: QR only (less work per frame), and the phone's own barcode detector where the browser has one (Android Chrome), which
    // reads a QR on a phone screen much more reliably than the JS decoder alone.
    const scanner = new Html5Qrcode('lg-redeem-qr-reader', {
      verbose: false,
      formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      experimentalFeatures: { useBarCodeDetectorIfSupported: true },
    });
    scannerRef.current = scanner;

    const sp = scanner.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1 },
      async (decodedText) => {
        if (processingRef.current) return;
        const code = extractGiftIdPublic(decodedText);
        if (!code) return;
        processingRef.current = true;
        await stopScanner();
        onCode(code);
      },
      () => {} // silent per-frame errors — normal when no QR is in frame
    );
    startPromiseRef.current = sp;
    try {
      await sp;
      if (gen !== generationRef.current) return;
      const videoEl = document.getElementById('lg-redeem-qr-reader')?.querySelector('video');
      streamRef.current = videoEl?.srcObject ?? null;
    } catch (err) {
      if (gen !== generationRef.current) return;
      const text = `${err?.name ?? ''} ${err?.message ?? err ?? ''}`.toLowerCase();
      setCameraError(!window.isSecureContext ? 'https' : /permission|notallowed|denied/.test(text) ? 'permission' : 'unavailable');
    }
  }, [onCode, stopScanner]);

  useEffect(() => {
    if (!active) return;
    // startScanner is async and only ever calls setCameraError on a real
    // camera failure (permission denied, insecure context, etc.) — a
    // genuine external-system (camera hardware) failure being reflected
    // into state, not a derived-from-props value the lint rule's "you
    // might not need an effect" guidance is actually aimed at. Same
    // camera-lifecycle shape as the admin/ precedent this file ports.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    startScanner();
    return () => {
      generationRef.current++;
      stopScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  if (cameraError) {
    const message = cameraError === 'https' ? labels.cameraHttps : cameraError === 'permission' ? labels.cameraPermission : labels.cameraUnavailable;
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card p-6 text-center" data-testid="qr-camera-error" data-reason={cameraError}>
        <Camera className="size-7 text-muted-foreground" strokeWidth={1.5} />
        <p className="text-sm text-muted-foreground">{message}</p>
        {cameraError !== 'https' && (
          <button type="button" onClick={() => startScanner()} className="min-h-11 rounded-full border border-border px-5 text-sm font-semibold text-navy hover:bg-muted">
            {labels.cameraRetry}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative aspect-square w-full max-w-70 overflow-hidden rounded-lg bg-black">
        <div id="lg-redeem-qr-reader" className="size-full" />
      </div>
      <p className="text-center text-xs text-muted-foreground">{labels.pointCamera}</p>
    </div>
  );
}
