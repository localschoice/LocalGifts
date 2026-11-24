// Optional device / engine override for the browser checks: DEVICE=<Playwright device name> ENGINE=chromium|firefox|webkit.
// Without either, scripts keep their own viewport and run on Chromium. WebKit (Safari's engine) may need WEBKIT_PATH=<executable> on
// machines where Playwright's own WebKit build is missing system libraries.
import { chromium, firefox, webkit, devices } from 'playwright';

export const ENGINE = ['firefox', 'webkit'].includes(process.env.ENGINE) ? process.env.ENGINE : 'chromium';
const base = { chromium, firefox, webkit }[ENGINE];
export const engine = {
  name: () => base.name(),
  launch: (opts = {}) => base.launch(ENGINE === 'webkit' && process.env.WEBKIT_PATH ? { executablePath: process.env.WEBKIT_PATH, ...opts } : opts),
};

export function ctxOptions(width, height, extra = {}) {
  const d = process.env.DEVICE ? devices[process.env.DEVICE] : null;
  if (process.env.DEVICE && !d) throw new Error(`unknown DEVICE ${process.env.DEVICE}`);
  if (!d) return { viewport: { width, height }, ...extra };
  const { defaultBrowserType, ...o } = d; // eslint-disable-line no-unused-vars
  if (ENGINE === 'firefox') delete o.isMobile; // Firefox has no mobile emulation mode; viewport, touch and UA still apply
  return { ...o, ...extra };
}
