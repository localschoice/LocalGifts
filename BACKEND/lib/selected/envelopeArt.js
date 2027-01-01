/**
 * lib/selected/envelopeArt.js
 *
 * Selected · Haarlem 30: the named envelope artwork at the top of the invitation email (client, 1 Jan 2027: "automatically
 * generating personalised envelopes in exactly the same style"). A server port of the client's email/build-art.mjs (Inkscape +
 * ImageMagick on a desktop): the blank envelope (brief.webp) stretched to 1120x1400, the gift mark and the business name in Caveat
 * on the card (same placement, tilt and line split as the personal page, lib/selected/render.js), cropped to 1120x686 with a black
 * fade at the top and bottom, JPEG quality 86 (4:2:0). The letters are drawn as outlines from the bundled Caveat font (opentype.js),
 * so no installed fonts are needed. The 30 original businesses keep the client's own files in mail-art/.
 */
import { existsSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import opentype from 'opentype.js';
import { handwritingLabels } from './render.js';
import ORIGINAL from './haarlem30.nl.json' with { type: 'json' };

const file = (name) => readFileSync(new URL(`./mail-art/${name}`, import.meta.url));
let font = null;
const caveat = () => {
  if (!font) { const b = file('Caveat_400Regular.woff'); font = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }
  return font;
};

const W = 1120; const H = 1400; const CROP_TOP = 513; const CROP_H = 686;
const INK = '#331b12';
// ImageMagick's label width (build-art.mjs) includes about 20 px of padding at 100 px; calibrated against the client's 29 files.
const WIDTH_PAD = 20;

/** The card lettering as SVG (page coordinates 480x600, drawn at 1120x1400), like build-art.mjs's lettering(). */
export function letteringSvg(name) {
  const f = caveat();
  const labels = handwritingLabels(String(name).trim());
  // build-art.mjs: size = min(52 or 34, 22000 / widest label measured at 100 px).
  const widest = Math.max(...labels.map((l) => f.getAdvanceWidth(l, 100) + WIDTH_PAD));
  const size = Math.min(labels.length === 1 ? 52 : 34, 22000 / widest);
  // build-art.mjs only swaps the font size: the line positions stay those of the personal page's own size (render.js).
  const pageSize = Math.min(labels.length === 1 ? 48 : 34, 432 / Math.max(...labels.map((l) => l.length)));
  const lines = labels.map((text, i) => {
    const y = labels.length === 1 ? 24 : 9 + i * pageSize * 0.99;
    const x = -f.getAdvanceWidth(text, size) / 2;
    return f.getPath(text, x, y, size).toPathData(2);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 480 600">`
    + '<g transform="translate(257,395) rotate(-9) skewX(9)">'
    + '<g transform="translate(-13,-46)" stroke="#936c35" stroke-width="1.45" fill="none" stroke-linejoin="round"><path d="M1 8H25V14H1ZM3 14V26H23V14M13 8V26M13 8C4 8 3 2 7 2Q11 2 13 8C15 2 19 0 21 3Q23 8 13 8Z"/></g>'
    + `<path fill="${INK}" d="${lines.join(' ')}"/>`
    + '</g></svg>';
}

const fade = (h, top) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">`
  + `<stop offset="0" stop-color="#090909" stop-opacity="${top ? 1 : 0}"/><stop offset="1" stop-color="#090909" stop-opacity="${top ? 0 : 1}"/>`
  + `</linearGradient></defs><rect width="${W}" height="${h}" fill="url(#g)"/></svg>`);

/** Characters the handwriting font cannot draw (they would show as empty boxes). Empty when the name is fine. */
export function missingLetters(name) {
  const f = caveat();
  return [...new Set([...String(name)].filter((ch) => ch !== ' ' && f.charToGlyphIndex(ch) === 0))];
}

const CACHE = new Map();

/** The envelope JPEG (1120x686) for a business name. Cached per name. */
export async function envelopeJpeg(name) {
  const key = String(name).trim();
  if (!key || key.length > 80 || missingLetters(key).length) throw Error('Invalid envelope name');
  if (CACHE.has(key)) return CACHE.get(key);
  const card = await sharp(file('brief.webp')).resize(W, H, { fit: 'fill' })
    .composite([{ input: Buffer.from(letteringSvg(key)), top: 0, left: 0 }]).png().toBuffer();
  const out = await sharp(card).extract({ left: 0, top: CROP_TOP, width: W, height: CROP_H })
    .composite([{ input: fade(140, true), gravity: 'north' }, { input: fade(148, false), gravity: 'south' }])
    .toColorspace('srgb').jpeg({ quality: 86, chromaSubsampling: '4:2:0', mozjpeg: false }).toBuffer();
  if (CACHE.size > 100) CACHE.clear();
  CACHE.set(key, out);
  return out;
}

const originalName = new Map(ORIGINAL.map((z) => [z.slug, z.business.name]));

/**
 * The envelope for an invitation record: null when the client's own file applies (one of the original businesses, name
 * unchanged), else the generated JPEG for the current name. Pass the result as `envelope` to lib/selected/invitationEmail.js.
 */
export async function envelopeArtFor(z) {
  const own = /^[a-z0-9-]+$/.test(z.slug) && originalName.get(z.slug) === z.business.name
    && existsSync(new URL(`./mail-art/${z.slug}.jpg`, import.meta.url));
  return own ? null : envelopeJpeg(z.business.name);
}
