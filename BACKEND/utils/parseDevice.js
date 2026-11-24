/**
 * utils/parseDevice.js
 *
 * Friendly "OS / Browser" string from a User-Agent header, e.g. "iPhone / Safari".
 * Same parsing rules already inlined in validate.controller.js and
 * scan.controller.js — factored out here so new call sites (LG redemption)
 * don't duplicate it a third time.
 */

export function parseDeviceFromUserAgent(userAgent) {
  const ua = userAgent ?? '';
  if (!ua) return null;

  let os = 'Desktop';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  return `${os} / ${browser}`;
}
