import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { MapPin, Camera, ArrowLeft, ScanLine } from 'lucide-react';
import { scanService } from '../services/scanService';
import { useCmsPage } from '../hooks/useCms';
import { safeSet } from '../lib/safeStorage';

function getScanTokenFromPath() {
  const segments = window.location.pathname.split('/');
  return segments[2] || null;
}

function extractPassId(qrText) {
  const match = qrText.match(/\/validate\/([A-Za-z0-9_-]{8,20})$/);
  return match ? match[1] : null;
}

// ── Styles ────────────────────────────────────────────────────────────────────

const S = {
  page: {
    minHeight: '100vh',
    background: 'var(--lc-dark-bg, #000)',
    color: 'var(--lc-dark-text-primary, #fff)',
    display: 'flex',
    flexDirection: 'column',
    fontFamily: 'system-ui, -apple-system, sans-serif',
  },
  header: {
    padding: '14px 20px',
    borderBottom: '1px solid var(--lc-border-dark)',
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    flexShrink: 0,
  },
  backBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 36,
    height: 36,
    borderRadius: 9999,
    background: 'var(--lc-dark-surface-subtle)',
    border: 'none',
    color: 'var(--lc-dark-text-primary, #fff)',
    cursor: 'pointer',
    flexShrink: 0,
  },
  logo: {
    height: 28,
    width: 'auto',
  },
  headerText: {
    display: 'flex',
    flexDirection: 'column',
  },
  brand: {
    fontSize: 11,
    fontWeight: 600,
    color: 'var(--lc-dark-text-secondary, #9ea1a5)',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
  },
  venueName: {
    fontSize: 17,
    fontWeight: 700,
    color: 'var(--lc-dark-text-primary, #fff)',
    lineHeight: 1.2,
  },
  venueCity: {
    fontSize: 12,
    color: 'var(--lc-dark-text-secondary, #9ea1a5)',
    display: 'flex',
    alignItems: 'center',
    gap: 3,
    marginTop: 2,
  },
  body: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px 20px',
    gap: 4,
  },
  title: {
    fontSize: 24,
    fontWeight: 700,
    color: 'var(--lc-dark-text-primary, #fff)',
    textAlign: 'center',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 15,
    color: 'var(--lc-dark-text-secondary, #9ea1a5)',
    textAlign: 'center',
    marginBottom: 24,
  },
  cameraWrap: {
    position: 'relative',
    width: '100%',
    maxWidth: 280,
    aspectRatio: '1',
    borderRadius: 16,
    overflow: 'hidden',
    background: '#0a0a0a',
  },
  scanFrame: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
  },
  corner: (pos) => ({
    position: 'absolute',
    width: 32,
    height: 32,
    borderColor: 'var(--lc-gold-bright, #F4B41A)',
    borderStyle: 'solid',
    borderWidth: 0,
    ...(pos === 'tl' && { top: 12, left: 12, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 8 }),
    ...(pos === 'tr' && { top: 12, right: 12, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 8 }),
    ...(pos === 'bl' && { bottom: 12, left: 12, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 8 }),
    ...(pos === 'br' && { bottom: 12, right: 12, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 8 }),
  }),
  hint: {
    fontSize: 14,
    color: 'var(--lc-dark-text-secondary, #9ea1a5)',
    textAlign: 'center',
    marginTop: 20,
  },
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.6)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
    padding: '24px 20px',
  },
  card: {
    background: 'var(--lc-dark-surface-subtle, rgba(255,255,255,0.045))',
    border: '1px solid var(--lc-border-dark)',
    borderRadius: 16,
    padding: '32px 28px',
    width: '100%',
    maxWidth: 360,
    textAlign: 'center',
  },
  spinner: {
    width: 32,
    height: 32,
    borderRadius: '50%',
    border: '3px solid var(--lc-border-dark)',
    borderTopColor: 'var(--lc-gold-bright, #F4B41A)',
    animation: 'lc-spin 0.8s linear infinite',
    margin: '0 auto 14px',
  },
  fullCenter: {
    minHeight: '100vh',
    background: 'var(--lc-dark-bg, #000)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '0 24px',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    color: 'var(--lc-dark-text-primary, #fff)',
    textAlign: 'center',
    flexDirection: 'column',
    gap: 8,
  },
  primaryBtn: {
    background: 'var(--lc-gold-bright, #F4B41A)',
    color: '#14110d',
    border: 'none',
    borderRadius: 8,
    padding: '10px 22px',
    fontSize: 14,
    fontWeight: 700,
    cursor: 'pointer',
  },
};

// ── Sub-components ────────────────────────────────────────────────────────────

const ScanFrame = () => (
  <div style={S.scanFrame} aria-hidden="true">
    <span style={S.corner('tl')} />
    <span style={S.corner('tr')} />
    <span style={S.corner('bl')} />
    <span style={S.corner('br')} />
  </div>
);

function CheckingOverlay({ t }) {
  return (
    <div style={S.overlay}>
      <div style={S.card}>
        <div style={S.spinner} />
        <div style={{ fontSize: 17, fontWeight: 600, color: 'var(--lc-dark-text-primary, #fff)' }}>{t('checking_title', 'Checking pass…')}</div>
        <div style={{ fontSize: 14, color: 'var(--lc-dark-text-secondary, #9ea1a5)', marginTop: 6 }}>{t('checking_subtitle', 'Please wait')}</div>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function ScanPage() {
  const t = useCmsPage('scan');
  const scanToken = getScanTokenFromPath();

  const [location, setLocation] = useState(null);
  const [loadingLocation, setLoadingLocation] = useState(true);
  const [locationError, setLocationError] = useState(false);

  // 'idle' | 'scanning' | 'checking' | 'error'
  const [phase, setPhase] = useState('idle');
  const [cameraError, setCameraError] = useState(null);

  const scannerRef      = useRef(null);
  const startPromiseRef = useRef(null);   // tracks the in-flight start() call
  const processingRef   = useRef(false);
  const generationRef   = useRef(0);
  // Holds the pending stop sequence so startScanner() can await full teardown
  // before creating a new scanner on the same DOM element.
  const pendingStopRef  = useRef(Promise.resolve());

  // Load location info on mount
  useEffect(() => {
    if (!scanToken) {
      setLocationError(true);
      setLoadingLocation(false);
      return;
    }
    scanService.getLocation(scanToken)
      .then((data) => {
        setLocation(data);
        // Persist deals so ScanResultPage can read them without a second fetch
        safeSet('lc_scan_deals', JSON.stringify(data.deals || []), window.sessionStorage);
        setLoadingLocation(false);
      })
      .catch(() => {
        setLocationError(true);
        setLoadingLocation(false);
      });
  }, [scanToken]);

  const stopScanner = useCallback(() => {
    const s  = scannerRef.current;
    const sp = startPromiseRef.current;
    scannerRef.current    = null;
    startPromiseRef.current = null;
    if (!s) return;
    // Await the in-flight start() before stopping — html5-qrcode throws if stop()
    // is called while start() hasn't finished, leaving the scanner running.
    pendingStopRef.current = (async () => {
      if (sp) try { await sp; } catch (_) {}
      try { await s.stop(); } catch (_) {}
      try {        s.clear(); } catch (_) {}
    })();
  }, []);

  const startScanner = useCallback(async () => {
    const gen = ++generationRef.current;

    // Wait for any in-flight stop() before touching the DOM element.
    await pendingStopRef.current;
    if (gen !== generationRef.current) return; // a newer call took over while we waited

    processingRef.current = false;

    const scanner = new Html5Qrcode('lc-qr-reader');
    scannerRef.current = scanner;
    setPhase('scanning');

    const sp = scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        async (decodedText) => {
          if (processingRef.current) return;
          const passId = extractPassId(decodedText);
          if (!passId) return;

          processingRef.current = true;
          await stopScanner();
          setPhase('checking');

          let data;
          try {
            data = await scanService.validatePass(passId, scanToken);
          } catch {
            data = { valid: false, status: 'Invalid', message: t('error_server', 'Could not reach server. Please try again.') };
          }

          // Store result then navigate — result page handles display
          safeSet('lc_scan_result', JSON.stringify(data), window.sessionStorage);
          window.history.pushState(null, '', `/scan/${scanToken}/result`);
          window.dispatchEvent(new PopStateEvent('popstate'));
        },
        () => {} // silent per-frame errors — normal when no QR in frame
      );
    startPromiseRef.current = sp;
    try {
      await sp;
    } catch (err) {
      if (gen !== generationRef.current) return; // stale — cleanup already called startScanner again
      console.error('[ScanPage] camera start error:', err);
      const msg = !window.isSecureContext
        ? t('error_https', 'Camera requires a secure connection (HTTPS). Ask your admin to enable HTTPS.')
        : err?.message?.toLowerCase().includes('permission')
          ? t('error_permission', 'Camera access was denied. Allow camera access in your browser settings and try again.')
          : t('error_generic', 'Could not start the camera. Make sure no other app is using it, then try again.');
      setCameraError(msg);
      setPhase('error');
    }
  }, [scanToken, stopScanner, t]);

  // Start scanner once location resolves.
  // stopScanner() now awaits the in-flight start() before calling stop(), so
  // StrictMode's cleanup always produces a fully-stopped, cleared container
  // before the second effect invocation creates a new scanner.
  useEffect(() => {
    if (loadingLocation || !location) return;
    startScanner();
    return () => {
      generationRef.current++;
      stopScanner();
    };
  }, [loadingLocation, location]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Early returns ─────────────────────────────────────────────────────────

  if (loadingLocation) {
    return (
      <>
        <style>{`@keyframes lc-spin { to { transform: rotate(360deg); } }`}</style>
        <div style={S.fullCenter}>
          <div style={S.spinner} />
          <div style={{ color: 'var(--lc-dark-text-secondary, #9ea1a5)', fontSize: 14 }}>{t('loading_label', 'Loading…')}</div>
        </div>
      </>
    );
  }

  if (locationError || !scanToken) {
    return (
      <div style={S.fullCenter}>
        <div style={{ marginBottom: 10, color: 'var(--lc-dark-text-secondary, #9ea1a5)' }}>
          <Camera size={40} strokeWidth={1.5} />
        </div>
        <div style={{ fontSize: 19, fontWeight: 700, marginBottom: 6, color: 'var(--lc-dark-text-primary, #fff)' }}>{t('invalid_link_title', 'Invalid scan link')}</div>
        <div style={{ fontSize: 14, color: 'var(--lc-dark-text-secondary, #9ea1a5)' }}>
          {t('invalid_link_body', 'This scan link is invalid. Contact your admin.')}
        </div>
      </div>
    );
  }

  // ── Main scan UI ──────────────────────────────────────────────────────────

  return (
    <>
      <style>{`
        @keyframes lc-spin { to { transform: rotate(360deg); } }
        #lc-qr-reader { border: none !important; background: transparent !important; }
        #lc-qr-reader video { display: block; width: 100% !important; height: 100% !important; object-fit: cover; }
        #lc-qr-reader__scan_region { background: transparent !important; }
        #lc-qr-reader__scan_region img { display: none !important; }
        #lc-qr-reader__dashboard { display: none !important; }
      `}</style>

      <div style={S.page}>
        {/* Header */}
        <header style={S.header}>
          <button style={S.backBtn} aria-label="Back" onClick={() => window.history.back()}>
            <ArrowLeft size={18} strokeWidth={2} />
          </button>
          <img
            src="/logo-without-text-white-stripe.png"
            alt="Locals Choice"
            style={S.logo}
            onError={(e) => { e.target.style.display = 'none'; }}
          />
          <div style={S.headerText}>
            <span style={S.brand}>{t('brand_label', 'Locals Choice')}</span>
            <span style={S.venueName}>{location.name}</span>
            {location.city && (
              <span style={S.venueCity}>
                <MapPin size={11} />
                {location.city}
              </span>
            )}
          </div>
        </header>

        {/* Body */}
        <div style={S.body}>
          <div style={{ display: phase === 'error' ? 'none' : undefined }}>
            <div style={S.title}>{t('title', 'Scan QR code')}</div>
            <div style={S.subtitle}>{t('subtitle', 'at the location')}</div>
          </div>

          {/* Camera container — always in DOM so html5-qrcode can attach */}
          <div style={{ ...S.cameraWrap, display: phase === 'error' ? 'none' : undefined }}>
            <div id="lc-qr-reader" style={{ width: '100%', height: '100%' }} />
            <ScanFrame />
          </div>

          {phase === 'scanning' && (
            <p style={S.hint}>{t('hint_scanning', "Point the camera at the customer's QR code.")}</p>
          )}
          {phase === 'idle'     && <p style={S.hint}>{t('hint_idle', 'Initialising camera…')}</p>}

          {phase === 'error' && (
            <div style={{ textAlign: 'center', maxWidth: 300 }}>
              <div style={{ color: 'var(--lc-dark-text-secondary, #9ea1a5)', marginBottom: 14 }}>
                <ScanLine size={44} strokeWidth={1.4} />
              </div>
              <p style={{ color: '#f87171', fontSize: 14, lineHeight: 1.6, marginBottom: 18 }}>
                {cameraError}
              </p>
              <button style={S.primaryBtn} onClick={() => { setCameraError(null); startScanner(); }}>
                {t('retry_cta', 'Try again')}
              </button>
            </div>
          )}
        </div>

        {/* Checking overlay */}
        {phase === 'checking' && <CheckingOverlay t={t} />}
      </div>
    </>
  );
}
