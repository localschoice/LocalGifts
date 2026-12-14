'use client';

/**
 * The public website's header. `dark` sits on a hero photo, `light` is the white bar of the supporting pages. The full menu from the
 * navigation mockup opens from the menu button at every width; on large screens the main links are also shown inline.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import { CONSUMER_LOGO } from '@/lib/brandAssets';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, LogIn, Menu, X } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';
import { useGiftsLink } from './WebsitePhaseProvider';
import { BUSINESS_LOGIN_HREF, SIGN_UP_HREF, SignUpButton } from './siteUi';
import { serif } from './fonts';

const MAIN_LINKS = [
  ['/', 'website.navigation.001'],
  ['/about', 'website.navigation.002'],
  ['/how-it-works', 'website.navigation.003'],
  ['/contact', 'website.navigation.004'],
];
export const SUGGEST_HREF = '/suggest-a-local-favourite';

// The Sales Page is the homepage before launch, and stays at /business afterwards.
const isCurrent = (href, pathname) => (href === '/' ? pathname === '/' || pathname === '/business' : pathname === href);

function MenuRow({ href, onClose, children }) {
  return (
    <Link href={href} onClick={onClose} className="flex items-center justify-between gap-3 py-3 text-lg">
      {children}
      <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
    </Link>
  );
}

function MenuPanel({ onClose }) {
  const { t } = useLocalization();
  const pathname = usePathname();
  const { live, href: giftsHref } = useGiftsLink();
  const panelRef = useRef(null);

  // A real modal: focus moves in, Tab stays in, Escape closes, the page behind does not scroll.
  useEffect(() => {
    const panel = panelRef.current;
    const focusable = () => panel.querySelectorAll('a[href], button:not([disabled])');
    focusable()[0]?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') return onClose();
      if (e.key !== 'Tab') return undefined;
      const items = focusable();
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      return undefined;
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = previousOverflow; };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-70 flex justify-end bg-neutral-950/50" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label={t('website.navigation.022')} data-testid="site-menu" className="flex h-full w-full flex-col overflow-y-auto bg-white px-6 pb-6 pt-5 text-neutral-900 sm:max-w-md">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="LocalGifts" className="inline-flex shrink-0"><Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={150} height={46} className="h-10 w-auto mix-blend-multiply" /></Link>
          <button type="button" onClick={onClose} aria-label={t('website.navigation.023')} data-testid="site-menu-close" className="flex size-11 items-center justify-center rounded-full transition hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <X className="size-7" aria-hidden="true" />
          </button>
        </div>

        <nav className="mt-5 divide-y divide-neutral-200 border-b border-neutral-200">
          {MAIN_LINKS.map(([href, key]) => {
            const current = isCurrent(href, pathname);
            return (
              <Link key={href} href={href} onClick={onClose} aria-current={current ? 'page' : undefined} className={`${serif.className} flex items-center justify-between py-2.5 text-[34px] font-bold leading-tight ${current ? 'text-primary' : ''}`}>
                <span>{t(key)}{current && '.'}</span>
                <ArrowRight className="size-6 shrink-0" strokeWidth={1.6} aria-hidden="true" />
              </Link>
            );
          })}
        </nav>

        <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.2em] text-navy">{t('website.navigation.005')}</p>
        <div className="border-b border-neutral-200 pb-2">
          <MenuRow href={giftsHref} onClose={onClose}>
            <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
              {t('website.navigation.006')}
              {!live && <span data-testid="nav-coming-soon-badge" className="rounded-full bg-neutral-200 px-2.5 py-0.5 text-xs text-navy">{t('website.navigation.007')}</span>}
            </span>
          </MenuRow>
          <MenuRow href={SUGGEST_HREF} onClose={onClose}>{t('website.navigation.008')}</MenuRow>
        </div>

        <div className="border-b border-neutral-200">
          <MenuRow href={BUSINESS_LOGIN_HREF} onClose={onClose}>
            <span className="flex items-center gap-3"><LogIn className="size-6" strokeWidth={1.6} aria-hidden="true" />{t('website.navigation.009')}</span>
          </MenuRow>
        </div>

        <div className="flex items-center justify-between py-4">
          <span className="text-lg">{t('website.navigation.010')}</span>
          <CustomerLanguageToggle />
        </div>

        <SignUpButton label={t('website.navigation.012')} className="mt-1 shrink-0" />
        <p className="mt-2.5 text-center text-sm text-neutral-500">{t('website.navigation.013')}</p>
      </div>
    </div>
  );
}

export function SiteHeader({ tone = 'light' }) {
  const { t, locale } = useLocalization();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuButton = useRef(null);
  const dark = tone === 'dark';

  const close = useCallback(() => {
    setOpen(false);
    menuButton.current?.focus();
  }, []);

  // The root layout cannot know the visitor's language, so the document language follows it here.
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  return (
    <header className={dark ? '' : 'sticky top-0 z-40 border-b border-neutral-100 bg-white/95 backdrop-blur'} data-testid="site-header">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <Link href="/" aria-label="LocalGifts" data-testid="site-logo" className="shrink-0">
          {dark
            ? <Image src={CONSUMER_LOGO.dark} alt="LocalGifts" width={1421} height={326} priority className="h-auto w-[122px]" />
            : <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={150} height={46} priority className="h-10 w-auto mix-blend-multiply" />}
        </Link>

        <nav className="hidden items-center gap-6 text-sm font-medium lg:flex" data-testid="site-nav-desktop">
          {MAIN_LINKS.map(([href, key]) => {
            const current = isCurrent(href, pathname);
            return (
              <Link key={href} href={href} aria-current={current ? 'page' : undefined} className={dark ? `hover:text-white ${current ? 'text-white underline underline-offset-4' : 'text-white/90'}` : current ? 'text-primary' : 'text-neutral-700 hover:text-neutral-950'}>
                {t(key)}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          <Link href={SIGN_UP_HREF} className="hidden h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-95 lg:flex">
            {t('website.navigation.024')} <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
          <button
            ref={menuButton}
            type="button"
            onClick={() => setOpen(true)}
            aria-label={t('website.navigation.022')}
            aria-expanded={open}
            data-testid="site-menu-open"
            className={`flex size-11 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${dark ? 'text-white hover:bg-white/10' : 'text-neutral-900 hover:bg-black/5'}`}
          >
            <Menu className="size-7" aria-hidden="true" />
          </button>
        </div>
      </div>
      {open && createPortal(<MenuPanel onClose={close} />, document.body)}
    </header>
  );
}
