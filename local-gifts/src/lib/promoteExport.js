/**
 * lib/promoteExport.js — Business Promote & Sales Pack.
 *
 * Turns the promotional template into a downloadable / shareable file: a PNG
 * (social post / story) or an A5 PDF (print card). Both are drawn by
 * promoteRender.js, the same renderer the on-screen preview uses, so the file
 * matches the preview 1:1. Rendering rejects (PromoteRenderError) when an
 * asset is missing; no file is produced then.
 */
import { jsPDF } from 'jspdf';
import { renderPromote, canvasToBlob } from './promoteRender';

async function renderToCanvas(params) {
  return renderPromote(document.createElement('canvas'), params);
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link); // Firefox needs it in the document
  link.click();
  link.remove();
  // Revoking right away cancels the download on iOS Safari.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** A5 print card: 148 × 210 mm page, the 1748 × 2480 px (300 dpi) render placed edge to edge. */
export async function exportA5Pdf(params, { filename = 'localgifts-print-card-a5.pdf' } = {}) {
  const canvas = await renderToCanvas({ ...params, format: 'a5' });
  const doc = new jsPDF({ unit: 'mm', format: 'a5', orientation: 'portrait', compress: true });
  doc.setProperties({ title: params.businessName || 'LocalGifts' });
  // JPEG: opaque by definition (no transparency that a viewer could show as black).
  doc.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, 148, 210);
  const blob = doc.output('blob');
  downloadBlob(blob, filename);
  return blob;
}

export async function exportSocialPng(params, { filename } = {}) {
  const blob = await canvasToBlob(await renderToCanvas(params));
  downloadBlob(blob, filename);
  return blob;
}

/** Native share (falls back to a download when files cannot be shared, e.g. desktop Chrome). */
export async function shareTemplatePng(params, { filename, title, text }) {
  const blob = await canvasToBlob(await renderToCanvas(params));
  const file = new File([blob], filename, { type: 'image/png' });

  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title, text }).catch(() => {});
    return true;
  }
  downloadBlob(blob, filename);
  return false;
}
