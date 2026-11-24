/**
 * lib/promoteExport.js — Business Promote & Sales Pack.
 *
 * Rasterizes the ONE reusable PromoteTemplate (see that component's own
 * header comment) into a downloadable/shareable file. Two outputs only,
 * per the brief: a PNG (social post/story — download + native share) and
 * a PDF (the A5 print card — "print-ready PDF"). Both start from the same
 * `html-to-image` PNG capture of a full-resolution, off-screen instance of
 * the template — no server-side rendering, no separate generator per
 * format.
 */
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

/** Rasterizes a DOM node (a full-resolution PromoteTemplate instance) to a PNG data URL. */
export async function captureTemplatePng(node, { pixelRatio = 2 } = {}) {
  return toPng(node, { pixelRatio, cacheBust: true });
}

export async function dataUrlToBlob(dataUrl) {
  return (await fetch(dataUrl)).blob();
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * A5 is a fixed real-world paper size (148mm × 210mm) — the PDF page is
 * always exactly that, regardless of the source image's own pixel
 * dimensions, so it's genuinely print-ready at 1:1 scale.
 */
export async function exportA5Pdf(node, { filename = 'localgifts-print-card-a5.pdf' } = {}) {
  const pngDataUrl = await captureTemplatePng(node);
  const doc = new jsPDF({ unit: 'mm', format: 'a5', orientation: 'portrait' });
  doc.addImage(pngDataUrl, 'PNG', 0, 0, 148, 210);
  const blob = doc.output('blob');
  downloadBlob(blob, filename);
  return blob;
}

export async function exportSocialPng(node, { filename } = {}) {
  const pngDataUrl = await captureTemplatePng(node);
  const blob = await dataUrlToBlob(pngDataUrl);
  downloadBlob(blob, filename);
  return blob;
}

/** Native share (falls back silently if unsupported — same pattern this app already uses, see RevealScreen.jsx). */
export async function shareTemplatePng(node, { filename, title, text }) {
  const pngDataUrl = await captureTemplatePng(node);
  const blob = await dataUrlToBlob(pngDataUrl);
  const file = new File([blob], filename, { type: 'image/png' });

  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title, text }).catch(() => {});
    return true;
  }
  // No file-share support (e.g. desktop Chrome) — fall back to a plain download.
  downloadBlob(blob, filename);
  return false;
}
