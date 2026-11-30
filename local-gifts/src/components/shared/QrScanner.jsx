'use client';

/**
 * Camera QR scanning for the staff Redeem screen (rule 51). Camera + decoding live in `lib/qrScan/cameraScan.js` (30 Nov 2026,
 * Additional tasks #2): html5-qrcode's own camera loop asked for a 640x480 picture and decoded a ~240 px copy of it, so a Gift QR on a
 * customer's phone only read when held very close, while the phone's normal camera read it at once. The ZXing decoder html5-qrcode
 * ships is still the decoder on iOS; the browser's BarcodeDetector is used where it supports QR.
 *
 * On a decoded value, calls `onCode(code)` with the credential: the voucher QR encodes a full `.../gifts/redeem/<token>` URL
 * (`BACKEND/lib/qr.js`), so the trailing path segment is taken rather than the whole scanned string.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { openCamera, createFrameDecoder, stopStream, cameraErrorReason } from '@/lib/qrScan/cameraScan';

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

const SCAN_INTERVAL_MS = 120;

export function QrScanner({ onCode, active, labels: labelsIn }) {
  const labels = { ...DEFAULT_LABELS, ...labelsIn };
  const [cameraError, setCameraError] = useState(null);
  const [attempt, setAttempt] = useState(0); // Try again: the error card replaced the video, so the effect starts a fresh camera
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const generationRef = useRef(0);
  const onCodeRef = useRef(onCode);
  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  const stopScanner = useCallback(() => {
    generationRef.current += 1;
    clearTimeout(timerRef.current);
    timerRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const startScanner = useCallback(async () => {
    stopScanner();
    const gen = generationRef.current;
    setCameraError(null);
    const video = videoRef.current;
    if (!video) return;
    try {
      const stream = await openCamera(video, () => gen === generationRef.current);
      if (gen !== generationRef.current) return stopStream(stream);
      streamRef.current = stream;
      const decoder = await createFrameDecoder(video);
      const tick = async () => {
        if (gen !== generationRef.current) return;
        let text = null;
        try {
          text = await decoder.decodeOnce();
        } catch {
          text = null;
        }
        if (gen !== generationRef.current) return;
        const code = text ? extractGiftIdPublic(text) : null;
        if (code) {
          stopScanner(); // one read per scan: the camera stays off until the page turns it on again
          onCodeRef.current(code);
          return;
        }
        timerRef.current = setTimeout(tick, SCAN_INTERVAL_MS);
      };
      tick();
    } catch (err) {
      if (gen !== generationRef.current) return;
      setCameraError(cameraErrorReason(err));
    }
  }, [stopScanner]);

  useEffect(() => {
    if (!active) return;
    // Starts the camera (an external system); setCameraError only reflects a real camera failure into state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    startScanner();
    // iOS stops the camera when the app goes to the background; start it again when the page is visible again.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const track = streamRef.current?.getVideoTracks?.()[0];
      if (!track || track.readyState === 'ended') startScanner();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      stopScanner();
    };
  }, [active, attempt, startScanner, stopScanner]);

  if (cameraError) {
    const message = cameraError === 'https' ? labels.cameraHttps : cameraError === 'permission' ? labels.cameraPermission : labels.cameraUnavailable;
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card p-6 text-center" data-testid="qr-camera-error" data-reason={cameraError}>
        <Camera className="size-7 text-muted-foreground" strokeWidth={1.5} />
        <p className="text-sm text-muted-foreground">{message}</p>
        {cameraError !== 'https' && (
          <button type="button" onClick={() => {
              setCameraError(null);
              setAttempt((a) => a + 1);
            }} className="min-h-11 rounded-full border border-border px-5 text-sm font-semibold text-navy hover:bg-muted">
            {labels.cameraRetry}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <div id="lg-redeem-qr-reader" className="relative aspect-square w-full max-w-70 overflow-hidden rounded-lg bg-black">
        {/* muted + playsInline: iOS Safari only shows a camera stream inline when both are set */}
        <video ref={videoRef} data-testid="qr-video" className="size-full object-cover" muted playsInline autoPlay aria-hidden="true" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-[12%] rounded-md border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.25)]" />
      </div>
      <p className="text-center text-xs text-muted-foreground">{labels.pointCamera}</p>
    </div>
  );
}
