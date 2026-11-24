/**
 * lib/imageValidation.js
 *
 * A4: real server-side image checks. multer's file.mimetype is only what the browser claimed, so this reads the file itself: the signature
 * decides the type (not the name or the header) and the dimensions come from the file's own header. Pure; no image library is installed
 * in this backend, and these three formats need none just to read a header.
 */

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MIN_IMAGE_SIDE = 100;
export const MAX_IMAGE_SIDE = 12000;

function jpegSize(buf) {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    if (marker === 0xff) { i += 1; continue; }
    if (marker === 0xd9 || marker === 0xda) return null;
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

function webpSize(buf) {
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X' && buf.length >= 30) return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  if (chunk === 'VP8 ' && buf.length >= 30) return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L' && buf.length >= 25) {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return null;
}

/** Reads the real type and size from the bytes. @returns {{ mimeType, width, height }|null} */
export function inspectImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 30) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    const size = jpegSize(buf);
    return size ? { mimeType: 'image/jpeg', ...size } : null;
  }
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mimeType: 'image/png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const size = webpSize(buf);
    return size ? { mimeType: 'image/webp', ...size } : null;
  }
  return null;
}

/**
 * @param {{ buffer: Buffer, size?: number }} file - a multer file
 * @returns {{ ok: true, mimeType, width, height } | { ok: false, code: string, message: string }}
 */
export function validateImageFile(file, { maxBytes = MAX_IMAGE_BYTES } = {}) {
  if (!file?.buffer?.length) return { ok: false, code: 'image_missing', message: 'No image file provided' };
  if (file.buffer.length > maxBytes) return { ok: false, code: 'image_too_large', message: `File exceeds ${Math.floor(maxBytes / 1048576)}MB limit` };
  const info = inspectImage(file.buffer);
  if (!info) return { ok: false, code: 'image_invalid_type', message: 'Only real JPEG, PNG or WebP images are accepted' };
  if (info.width < MIN_IMAGE_SIDE || info.height < MIN_IMAGE_SIDE) {
    return { ok: false, code: 'image_too_small', message: `Images must be at least ${MIN_IMAGE_SIDE} x ${MIN_IMAGE_SIDE} pixels` };
  }
  if (info.width > MAX_IMAGE_SIDE || info.height > MAX_IMAGE_SIDE) {
    return { ok: false, code: 'image_too_large', message: `Images must be at most ${MAX_IMAGE_SIDE} pixels on each side` };
  }
  return { ok: true, ...info };
}
