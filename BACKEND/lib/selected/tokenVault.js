/**
 * Selected · Haarlem 30: the personal link's token kept encrypted, so a follow-up email can repeat the same link (client,
 * 1 Jan 2027). AES-256-GCM; the business slug is bound in as additional data, so a stored value cannot be moved to another business.
 *
 * Key: SELECTED_LINK_KEY (32 bytes, base64) when set, otherwise derived from JWT_SECRET with HKDF. Changing that secret makes the
 * stored tokens unreadable: follow-ups then need a new invitation email (links already sent keep working, they only need the hash).
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const VERSION = 'v1';

function key() {
  const own = process.env.SELECTED_LINK_KEY;
  if (own) {
    const k = Buffer.from(own, 'base64');
    if (k.length === 32) return k;
    throw new Error('SELECTED_LINK_KEY must be 32 bytes, base64');
  }
  const secret = process.env.JWT_SECRET;
  if (!secret) return null;
  return Buffer.from(hkdfSync('sha256', secret, 'localgifts-selected', 'link-token-v1', 32));
}

/** Encrypted token, or null when no key is configured (the link still works; only follow-ups are unavailable). */
export function sealToken(token, slug) {
  const k = key();
  if (!k) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', k, iv);
  cipher.setAAD(Buffer.from(String(slug)));
  const body = Buffer.concat([cipher.update(String(token), 'utf8'), cipher.final()]);
  return [VERSION, iv.toString('base64url'), body.toString('base64url'), cipher.getAuthTag().toString('base64url')].join('.');
}

/** The token, or null when the value is missing, tampered with, for another business or sealed with another key. */
export function openToken(sealed, slug) {
  try {
    const [v, iv, body, tag] = String(sealed ?? '').split('.');
    if (v !== VERSION || !iv || !body || !tag) return null;
    const k = key();
    if (!k) return null;
    const decipher = createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64url'));
    decipher.setAAD(Buffer.from(String(slug)));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
