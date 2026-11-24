import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { ArrowLeft, ExternalLink, AlertTriangle, ScanLine } from 'lucide-react';
import { useCmsPage } from '../hooks/useCms';

function isValidHttpUrl(text) {
  let url;
  try {
    url = new URL((text || '').trim());
  } catch {
    return false;
  }
  return url.protocol === 'http:' || url.protocol === 'https:';
}

// When the user arrived here to scan for one specific benefit (e.g. from BenefitDetails.js's
// "Scan QR" CTA), tag the venue's claim URL with that deal id so the claim page opens scoped
// to just that benefit instead of the location's full deal picker.
function withDealId(url, dealId) {
  if (!dealId) return url;
  try {
    const u = new URL(url);
    u.searchParams.set('deal_id', dealId);
    return u.toString();
  } catch {
    return url;
  }
}

// ── Styles ────────────────────────────────────────────────────────────────────

const S = {
  page: {
    minHeight: '100vh',
    background: 'var(--lc-dark-bg, #000)',
    color: 'var(--lc-dark-text-primary, #fff)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    fontFamily: 'inherit',
    padding: '20px 20px 60px',
  },
  backBtn: {
    alignSelf: 'flex-start',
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
    marginBottom: 24,
  },
  heading: {
    fontSize: 24,
    fontWeight: 700,
    color: 'var(--lc-dark-text-primary, #fff)',
    marginBottom: 4,
    textAlign: 'center',
  },
  subheading: {
    fontSize: 15,
    color: 'var(--lc-dark-text-secondary, #9ea1a5)',
    textAlign: 'center',
    marginBottom: 28,
    maxWidth: 320,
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
  card: {
    background: 'var(--lc-dark-surface-subtle, rgba(255,255,255,0.045))',
    border: '1px solid var(--lc-border-dark)',
    borderRadius: 16,
    padding: '32px 28px',
    width: '100%',
    maxWidth: 360,
    textAlign: 'center',
  },
  iconCircle: (color) => ({
    width: 72,
    height: 72,
    borderRadius: '50%',
    background: `${color}22`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    margin: '0 auto 16px',
  }),
  cardTitle: {
    fontSize: 20,
    fontWeight: 700,
    marginBottom: 8,
    color: 'var(--lc-dark-text-primary, #fff)',
  },
  cardMessage: {
    fontSize: 14,
    color: 'var(--lc-dark-text-secondary, #9ea1a5)',
    marginBottom: 22,
    wordBreak: 'break-word',
  },
  link: {
    fontSize: 13,
    color: 'var(--lc-dark-text-primary, #fff)',
    background: 'var(--lc-dark-surface-subtle)',
    borderRadius: 8,
    padding: '10px 14px',
    marginBottom: 22,
    wordBreak: 'break-all',
    fontFamily: 'monospace',
  },
  btnRow: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  primaryBtn: {
    background: 'var(--lc-gold-bright, #F4B41A)',
    color: '#14110d',
    border: 'none',
    borderRadius: 8,
    padding: '12px 22px',
    fontSize: 14,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryBtn: {
    background: 'transparent',
    color: 'var(--lc-dark-text-primary, #fff)',
    border: '1px solid var(--lc-border-dark)',
    borderRadius: 8,
    padding: '12px 22px',
    fontSize: 14,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  spinner: {
    width: 32,
    height: 32,
    borderRadius: '50%',
    border: '3px solid var(--lc-border-dark)',
    borderTopColor: 'var(--lc-gold-bright, #F4B41A)',
    animation: 'qrsp-spin 0.8s linear infinite',
    margin: '0 auto 14px',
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

function ResultCard({ status, detectedUrl, onOpenAgain, onScanAnother, t }) {
  if (status === 'valid') {
    return (
      <div style={S.card}>
        <div style={S.iconCircle('#16a34a')}>
          <ExternalLink size={30} color="#16a34a" strokeWidth={2} />
        </div>
        <div style={S.cardTitle}>{t('result_valid_title', 'Link found')}</div>
        <div style={S.cardMessage}>{t('result_valid_body', 'Tap below to open this link in a new tab.')}</div>
        <div style={S.link}>{detectedUrl}</div>
        <div style={S.btnRow}>
          <button style={S.primaryBtn} onClick={onOpenAgain}>
            <ExternalLink size={16} />
            {t('open_link_cta', 'Open link')}
          </button>
          <button style={S.secondaryBtn} onClick={onScanAnother}>
            <ScanLine size={16} />
            {t('scan_another_cta', 'Scan another code')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={S.card}>
      <div style={S.iconCircle('#dc2626')}>
        <AlertTriangle size={30} color="#dc2626" strokeWidth={2} />
      </div>
      <div style={S.cardTitle}>{t('result_invalid_title', 'Not a valid link')}</div>
      <div style={S.cardMessage}>
        {t('result_invalid_body', "This QR code doesn't contain a web link. Please try scanning a different code.")}
      </div>
      <div style={S.btnRow}>
        <button style={S.primaryBtn} onClick={onScanAnother}>
          <ScanLine size={16} />
          {t('retry_cta', 'Try again')}
        </button>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function QRScanPage({ dealId = null }) {
  const t = useCmsPage('qr_scan');
  // 'idle' | 'scanning' | 'result' | 'error'
  const [phase, setPhase] = useState('idle');
  const [resultStatus, setResultStatus] = useState(null); // 'valid' | 'invalid'
  const [detectedUrl, setDetectedUrl] = useState(null);
  const [cameraError, setCameraError] = useState(null);

  const scannerRef      = useRef(null);
  const startPromiseRef = useRef(null);
  const processingRef   = useRef(false);
  const generationRef   = useRef(0);
  const pendingStopRef  = useRef(Promise.resolve());

  const stopScanner = useCallback(() => {
    const s  = scannerRef.current;
    const sp = startPromiseRef.current;
    scannerRef.current    = null;
    startPromiseRef.current = null;
    if (!s) return;
    pendingStopRef.current = (async () => {
      if (sp) try { await sp; } catch (_) {}
      try { await s.stop(); } catch (_) {}
      try {        s.clear(); } catch (_) {}
    })();
  }, []);

  const startScanner = useCallback(async () => {
    const gen = ++generationRef.current;

    await pendingStopRef.current;
    if (gen !== generationRef.current) return;

    processingRef.current = false;
    setCameraError(null);

    const scanner = new Html5Qrcode('qrsp-qr-reader');
    scannerRef.current = scanner;
    setPhase('scanning');

    const sp = scanner.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 240, height: 240 } },
      async (decodedText) => {
        if (processingRef.current) return;
        processingRef.current = true;
        await stopScanner();

        if (isValidHttpUrl(decodedText)) {
          const url = withDealId(decodedText.trim(), dealId);
          setDetectedUrl(url);
          setResultStatus('valid');
        } else {
          setDetectedUrl(null);
          setResultStatus('invalid');
        }
        setPhase('result');
      },
      () => {} // silent per-frame errors — normal when no QR in frame
    );
    startPromiseRef.current = sp;
    try {
      await sp;
    } catch (err) {
      if (gen !== generationRef.current) return;
      console.error('[QRScanPage] camera start error:', err);
      const msg = !window.isSecureContext
        ? t('error_https', 'Camera requires a secure connection (HTTPS).')
        : err?.message?.toLowerCase().includes('permission')
          ? t('error_permission', 'Camera access was denied. Allow camera access in your browser settings and try again.')
          : t('error_generic', 'Could not start the camera. Make sure no other app is using it, then try again.');
      setCameraError(msg);
      setPhase('error');
    }
  }, [stopScanner, t, dealId]);

  useEffect(() => {
    startScanner();
    return () => {
      generationRef.current++;
      stopScanner();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpenAgain = () => {
    if (detectedUrl) window.open(detectedUrl, '_blank', 'noopener,noreferrer');
  };

  const handleScanAnother = () => {
    setResultStatus(null);
    setDetectedUrl(null);
    startScanner();
  };

  return (
    <>
      <style>{`
        @keyframes qrsp-spin { to { transform: rotate(360deg); } }
        #qrsp-qr-reader { border: none !important; background: transparent !important; }
        #qrsp-qr-reader video { display: block; width: 100% !important; height: 100% !important; object-fit: cover; }
        #qrsp-qr-reader__scan_region { background: transparent !important; }
        #qrsp-qr-reader__scan_region img { display: none !important; }
        #qrsp-qr-reader__dashboard { display: none !important; }
      `}</style>

      <div style={S.page}>
        <button style={S.backBtn} aria-label="Back" onClick={() => window.history.back()}>
          <ArrowLeft size={18} strokeWidth={2} />
        </button>

        <div style={S.heading}>{t('title', 'Scan QR code')}</div>
        <div style={S.subheading}>
          {t('subtitle', 'Point the camera at the Locals Choice QR code.')}
        </div>

        {/* Camera container — always in DOM so html5-qrcode can attach */}
        <div style={{ ...S.cameraWrap, display: phase === 'scanning' || phase === 'idle' ? undefined : 'none' }}>
          <div id="qrsp-qr-reader" style={{ width: '100%', height: '100%' }} />
          <ScanFrame />
        </div>

        {phase === 'scanning' && (
          <p style={S.hint}>{t('hint_scanning', 'Point the camera at the LOCALS CHOICE QR code.')}</p>
        )}
        {phase === 'idle'     && (
          <>
            <div style={{ ...S.spinner, marginTop: 20 }} />
            <p style={S.hint}>{t('hint_idle', 'Initialising camera…')}</p>
          </>
        )}

        {phase === 'result' && (
          <ResultCard
            status={resultStatus}
            detectedUrl={detectedUrl}
            onOpenAgain={handleOpenAgain}
            onScanAnother={handleScanAnother}
            t={t}
          />
        )}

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
    </>
  );
}
