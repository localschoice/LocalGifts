/**
 * High-resolution PNG export of a Gift card (spec section 8): a side at 1600x1009, or both sides as one matched pair, with no white
 * margin (the rounded corners stay transparent). The card is rendered off-screen at full canvas size in `static` mode, so a saved image
 * never states a balance: it prints the link to the live page instead.
 */
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { toPng } from 'html-to-image';
import { VoucherCardBack } from '@/components/voucher/VoucherCardBack';
import { VoucherCardFront } from '@/components/voucher/VoucherCardFront';

const WIDTH = 1600;
const HEIGHT = 1009;
const GAP = 60;
const FACES = ["700 40px 'LG Card Display'", "400 40px 'LG Card Serif'", "400 40px 'LG Card Sans'", "700 40px 'LG Card Sans'"];
const EMPTY_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

function sideElement(side, card, locale, origin) {
  const box = { width: WIDTH, height: HEIGHT, flex: 'none' };
  const Side = side === 'front' ? VoucherCardFront : VoucherCardBack;
  return createElement('div', { key: side, style: box }, createElement(Side, { card, locale, mode: 'static', origin }));
}

/** @returns {Promise<string>} a PNG data URL */
export async function renderCardPng({ card, locale, side, origin = window.location.origin }) {
  const sides = side === 'pair' ? ['front', 'back'] : [side];
  const width = sides.length * WIDTH + (sides.length - 1) * GAP;
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-${width + 200}px;top:0;width:${width}px;height:${HEIGHT}px;display:flex;gap:${GAP}px;pointer-events:none`;
  host.setAttribute('aria-hidden', 'true');
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    root.render(sides.map((s) => sideElement(s, card, locale, origin)));
    await new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });
    await Promise.all(FACES.map((face) => document.fonts.load(face, '€Gift')));
    await document.fonts.ready;
    await Promise.all([...host.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
    return await toPng(host, { width, height: HEIGHT, pixelRatio: 1, cacheBust: false, imagePlaceholder: EMPTY_PIXEL, style: { position: 'static', left: '0' } });
  } finally {
    root.unmount();
    host.remove();
  }
}

export function downloadDataUrl(dataUrl, filename) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
