'use client';

/**
 * PromoteTemplate — the ONE reusable marketing template of the Business
 * Promote & Sales Pack (A5 print card, 1:1 social post, 9:16 story).
 * Only the business name, the QR and the account's language are dynamic.
 *
 * The preview is drawn by lib/promoteRender.js on a canvas at the exact
 * output size and scaled down by CSS; the downloads call the same renderer
 * with the same parameters (usePromoteParams), so preview and file match 1:1.
 *
 * Background art (public/templates/*.png) is the client's own artwork; the
 * renderer only overlays the dynamic content on it.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { PROMOTE_FORMATS, renderPromote } from '@/lib/promoteRender';

export { PROMOTE_FORMATS };

/** Everything the renderer needs, for the preview and the export alike. */
export function usePromoteParams(format, promote) {
  const { t } = useBusinessLocalization();
  const headlineLead = t('promote.template.headline_lead', 'Give ');
  const headlineTrail = t('promote.template.headline_trail', 'as a gift');
  const tagline = t('promote.template.tagline', 'Scan and discover our Gifts');
  return useMemo(
    () => ({ format, businessName: promote?.businessName || '', qrCodeDataUrl: promote?.qrCodeDataUrl, headlineLead, headlineTrail, tagline }),
    [format, promote?.businessName, promote?.qrCodeDataUrl, headlineLead, headlineTrail, tagline]
  );
}

export function PromoteTemplate({ params, className = '' }) {
  const { t } = useBusinessLocalization();
  const canvasRef = useRef(null);
  const [state, setState] = useState({ key: null, status: 'loading' });
  const { width, height } = PROMOTE_FORMATS[params.format];
  const key = JSON.stringify(params);

  useEffect(() => {
    let live = true;
    // Drawn off-screen and copied only by the latest render, so a slow older one can't overwrite it.
    renderPromote(document.createElement('canvas'), params)
      .then((off) => {
        const canvas = canvasRef.current;
        if (!live || !canvas) return;
        canvas.width = off.width;
        canvas.height = off.height;
        canvas.getContext('2d').drawImage(off, 0, 0);
        setState({ key, status: 'ready' });
      })
      .catch(() => live && setState({ key, status: 'error' }));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const status = state.key === key ? state.status : 'loading';
  return (
    <div className={`relative w-full overflow-hidden bg-muted ${className}`} style={{ aspectRatio: `${width} / ${height}` }}>
      <canvas
        ref={canvasRef}
        data-testid="promote-preview"
        data-status={status}
        role="img"
        aria-label={`${params.headlineLead}${params.businessName} ${params.headlineTrail}`.trim()}
        className={`block size-full transition-opacity ${status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
      />
      {status === 'loading' && <div className="absolute inset-0 animate-pulse bg-muted" />}
      {status === 'error' && (
        <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-muted-foreground">
          {t('promote.template.error', 'This preview could not be loaded. Please try again.')}
        </p>
      )}
    </div>
  );
}
