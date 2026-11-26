/**
 * lib/promoteRender.js — Business Promote & Sales Pack.
 *
 * The ONE renderer for the promotional template (A5 print card, 1:1 post,
 * 9:16 story). It draws straight onto a <canvas>; the on-screen preview
 * (PromoteTemplate.jsx) and every downloaded / shared file (promoteExport.js)
 * call this same function, so preview and export are the same pixels.
 *
 * Export correction (26 Nov 2026): the earlier export rasterised the DOM
 * preview with html-to-image (an SVG foreignObject). WebKit (iOS Safari)
 * does not paint <img> inside a foreignObject, so the background art and the
 * QR were missing, the transparent result showed black in Photos, and the
 * logo kept a white box (mix-blend-mode is not applied there).
 *
 * Every image is loaded and decoded before anything is drawn; a failed asset
 * throws PromoteRenderError, so an incomplete file is never produced.
 */

// Output sizes in pixels. A5 = 148 × 210 mm at 300 dpi; post / story keep
// the sizes the export produced before (native artwork × 2).
export const PROMOTE_FORMATS = {
  a5: { background: '/templates/a5.png', width: 1748, height: 2480 },
  post: { background: '/templates/post.png', width: 2508, height: 2508 },
  story: { background: '/templates/story.png', width: 1880, height: 3344 },
};

const LOGO = '/brand/localgifts-logo.svg';
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'; // = --font-sans
const INK = '#1A1A2E';
const RED = '#D30014'; // = --primary
const GREY = '#6B6B7A';

export class PromoteRenderError extends Error {}

const imageCache = new Map();

function loadImage(src) {
  if (!imageCache.has(src)) {
    const p = new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new PromoteRenderError(`asset failed: ${src.slice(0, 60)}`));
      img.src = src;
    })
      .then(async (img) => {
        if (img.decode) await img.decode().catch(() => {});
        if (!img.naturalWidth) throw new PromoteRenderError(`asset empty: ${src.slice(0, 60)}`);
        return img;
      })
      .catch((err) => {
        imageCache.delete(src); // allow a retry
        throw err;
      });
    imageCache.set(src, p);
  }
  return imageCache.get(src);
}

/** Splits `text` into lines no wider than maxWidth (breaks inside a word only when the word alone is too wide). */
function wrapText(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) { line = next; continue; }
    if (line) lines.push(line);
    line = word;
    while (ctx.measureText(line).width > maxWidth && line.length > 1) {
      let cut = line.length - 1;
      while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > maxWidth) cut -= 1;
      lines.push(line.slice(0, cut));
      line = line.slice(cut);
    }
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Draws the template for `format` into `canvas` (resized to the format's
 * output size). Resolves once every pixel is final; rejects with
 * PromoteRenderError when an asset (art, logo, QR) cannot be loaded.
 */
export async function renderPromote(canvas, { format, businessName, qrCodeDataUrl, headlineLead, headlineTrail, tagline }) {
  const spec = PROMOTE_FORMATS[format];
  if (!spec) throw new PromoteRenderError(`unknown format ${format}`);
  if (!qrCodeDataUrl) throw new PromoteRenderError('QR missing');
  const [bg, logo, qr] = await Promise.all([loadImage(spec.background), loadImage(LOGO), loadImage(qrCodeDataUrl)]);
  if (typeof document !== 'undefined' && document.fonts?.ready) await document.fonts.ready;

  const W = spec.width;
  const H = spec.height;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new PromoteRenderError('canvas unavailable');
  ctx.save();

  // Opaque base, then the artwork (object-cover).
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  const cover = Math.max(W / bg.naturalWidth, H / bg.naturalHeight);
  const bw = bg.naturalWidth * cover;
  const bh = bg.naturalHeight * cover;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bg, (W - bw) / 2, (H - bh) / 2, bw, bh);

  // Logo top-left (6% / 5%, 24% wide), multiplied so its white box disappears.
  const lw = W * 0.24;
  const lh = lw * (logo.naturalHeight / logo.naturalWidth);
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(logo, W * 0.06, H * 0.05, lw, lh);
  ctx.globalCompositeOperation = 'source-over';

  // Content column: 6% side insets, 22% from the top, 30% from the bottom.
  const colX = W * 0.06;
  const colW = W * 0.88;
  const colTop = H * 0.22;
  const colBottom = H * 0.70;
  const cx = W / 2;
  const qrBox = colW * 0.34;
  const tagSize = W * 0.034;
  const tagLine = tagSize * 1.5;
  const minGap = H * 0.015;

  // Headline: lead + name wraps; the trail is its own red line. A long name
  // shrinks the headline so it never runs into the QR.
  let size = W * 0.064;
  let leadLines;
  let trailLines;
  for (;;) {
    ctx.font = `600 ${size}px ${FONT}`;
    leadLines = wrapText(ctx, `${headlineLead}${businessName}`.trim(), colW);
    trailLines = wrapText(ctx, headlineTrail.trim(), colW);
    const height = (leadLines.length + trailLines.length) * size * 1.25;
    if (height + qrBox + tagLine + 2 * minGap <= colBottom - colTop || size < W * 0.03) break;
    size *= 0.94;
  }
  const lineH = size * 1.25;
  const headH = (leadLines.length + trailLines.length) * lineH;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${size}px ${FONT}`;
  [...leadLines.map((t) => [t, INK]), ...trailLines.map((t) => [t, RED])].forEach(([text, color], i) => {
    ctx.fillStyle = color;
    ctx.fillText(text, cx, colTop + i * lineH + lineH / 2);
  });

  // Tagline sits on the column's bottom edge; the QR is centred between.
  ctx.font = `600 ${tagSize}px ${FONT}`;
  ctx.fillStyle = GREY;
  ctx.fillText(tagline, cx, colBottom - tagLine / 2, colW);

  const gap = (colBottom - colTop - headH - qrBox - tagLine) / 2;
  const boxX = cx - qrBox / 2;
  const boxY = colTop + headH + gap;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.12)';
  ctx.shadowBlur = W * 0.02;
  ctx.shadowOffsetY = W * 0.008;
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, boxX, boxY, qrBox, qrBox, W * 0.06); // rounded-[6cqw]
  ctx.fill();
  ctx.restore();

  // QR: padding 4% of the column, drawn without smoothing so modules stay sharp
  // (the QR image carries its own 2-module white margin inside the white box).
  const pad = colW * 0.04;
  const qrSize = Math.round(qrBox - 2 * pad);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, Math.round(boxX + pad), Math.round(boxY + pad), qrSize, qrSize);
  ctx.restore();
  return canvas;
}

export function canvasToBlob(canvas, type = 'image/png', quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new PromoteRenderError('encode failed'))), type, quality);
  });
}
