'use client';

/**
 * Renders a full-native-pixel-size, visually hidden instance of
 * PromoteTemplate purely so promoteExport.js's html-to-image capture has
 * a real, correctly-sized DOM node to rasterize — kept separate from
 * whatever smaller/responsive instance is shown as the on-screen preview.
 *
 * Direct user bug fix, round 2 — two wrong hiding techniques tried and
 * ruled out by actually reproducing the capture in isolation (Playwright
 * + the real html-to-image build) before touching this file again:
 *   1. `opacity: 0` — html-to-image clones the live DOM and re-renders
 *      that clone's own computed styles, opacity included, so the
 *      "hidden" opacity was baked into the captured pixels as full
 *      transparency (→ blank/white PNG and PDF).
 *   2. `position: fixed; left: -99999px` — html-to-image rasterizes via
 *      an isolated SVG `foreignObject`; a `position: fixed` subtree
 *      renders blank in that context regardless of image loading —
 *      confirmed by reproducing this exact structure standalone, sized
 *      correctly (right byte count for a real image) but pure white.
 * What actually works: a zero-size `overflow: hidden` ancestor
 * (`position: absolute`, not `fixed`) with the real, fixed-width content
 * inside it as a normal, statically-positioned block — hidden from the
 * page's own layout/scroll, but rendered normally as far as html-to-
 * image's cloned-node capture is concerned. Verified by capturing this
 * exact structure and inspecting the resulting PNG before applying it
 * here.
 */
import { forwardRef } from 'react';
import { PromoteTemplate, PROMOTE_FORMATS } from './PromoteTemplate';

export const ExportableTemplate = forwardRef(function ExportableTemplate(
  { format, businessName, qrCodeDataUrl },
  ref
) {
  const { width } = PROMOTE_FORMATS[format];
  return (
    <div aria-hidden="true" className="pointer-events-none absolute size-0 overflow-hidden">
      <div ref={ref} style={{ width }}>
        <PromoteTemplate format={format} businessName={businessName} qrCodeDataUrl={qrCodeDataUrl} />
      </div>
    </div>
  );
});
