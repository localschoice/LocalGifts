'use client';

/**
 * The consumer hamburger menu (client brief "Header, navigation & logos", 27 Nov 2026, pages 4-5): a right-side panel over a backdrop.
 *   - Slides in from the right in 250 ms (ease-out), the backdrop fades in faster (globals.css .lg-menu-*); reduced motion = no animation.
 *   - Closes via the X, a tap on the backdrop, Escape, the browser Back action, or a destination tap (which closes the panel and then
 *     navigates; repeated taps navigate once).
 *   - Focus moves into the panel, stays there while it is open and returns to the menu button on dismissal. The background is inert and
 *     does not scroll; only the panel body scrolls, its header stays put.
 *   - Both groups start collapsed each time and expand independently (height + chevron animate).
 *   - The NL / EN switch lives only here (removed from the header) and applies at once, the panel stays open.
 *   - 30 Nov 2026 (brief "Header refinement"): the Light/Dark switch moved here too, a row directly above the language switch.
 * Destinations are existing pages only (MENU_HREFS). The parent mounts it with a new key per opening and unmounts it MENU_CLOSE_MS after
 * closing (see TopNav).
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, ChevronDown, ChevronRight, Heart, LogOut, Mail, MailPlus, MapPin, User, X } from 'lucide-react';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { HOW_IT_WORKS_HREF, BRAND_PAGE_HREFS } from '@/lib/brandPages';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { ThemeToggle } from '@/components/theme/ThemeToggle';

const [STORY_HREF, GIVE_EXPERIENCE_HREF, YOUR_WAY_HREF] = BRAND_PAGE_HREFS;

// Existing routes for every row (27 Nov 2026).
export const MENU_HREFS = {
  how: HOW_IT_WORKS_HREF, // consumer "How LocalGifts works" page
  story: STORY_HREF,
  giveExperience: GIVE_EXPERIENCE_HREF,
  yourWay: YOUR_WAY_HREF,
  tip: '/suggest-a-local-favourite', // the existing "Tip een lokale favoriet" flow (website page)
  bizHow: '/how-it-works', // the website's business explanation ("Hoe werkt het")
  bizPricing: '/business#pricing', // Business Sales Page, subscription block
  bizPartner: '/sign-up?type=business', // business registration (the website's "Sign up my business")
  businessCenter: '/business/home', // the business app; its own sign-in rules apply (AuthGuard)
  faq: '/support', // Help & Support topics (the app's FAQ screen)
  help: '/contact', // the website contact page
  terms: '/profile/terms',
  privacy: '/profile/privacy-policy',
  cookies: '/profile/cookies',
  // Likes & Wishlist V3 (1 Dec 2026): the phone's fifth tab became "Menu", so the account destinations live here too (signed in only).
  profile: '/profile',
  favorites: '/favorites',
  // Invite V2 (1 Dec 2026): the organiser's invitations and the create flow (signed in only, like the rows above).
  invites: '/invites',
  inviteNew: '/invites/new',
};

export const MENU_CLOSE_MS = 260;

function isPlainClick(e) {
  return !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0);
}

export function ConsumerMenu({ open, onClose, triggerRef }) {
  const { t, locale, setLocale } = useLocalization();
  const { session, signOut } = useCustomerAuth();
  const router = useRouter();
  const panelRef = useRef(null);
  const closeBtnRef = useRef(null);
  const [shown, setShown] = useState(false);
  const [groups, setGroups] = useState({ about: false, business: false }); // both collapsed on every opening
  const [pendingHref, setPendingHref] = useState(null);
  const navigatingRef = useRef(false);
  const historyEntryRef = useRef(false);
  const afterPopRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  const titleId = useId();

  // The parent mounts this component (with a fresh key) for each opening and keeps it mounted ~260 ms after `open` turns false, so the
  // slide-out can play. `shown` flips one frame after mounting so the slide-in plays too.
  useEffect(() => {
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
    return () => cancelAnimationFrame(raf);
  }, []);

  // Back action: opening adds one history entry for the same URL; Back (popstate) closes the panel.
  useEffect(() => {
    if (!open) return undefined;
    try {
      window.history.pushState({ lgMenu: true }, ''); // same URL; Next keeps its own state on the entry
      historyEntryRef.current = true;
    } catch { historyEntryRef.current = false; }
    const onPop = () => {
      historyEntryRef.current = false;
      const next = afterPopRef.current;
      afterPopRef.current = null;
      onCloseRef.current?.();
      if (!next) window.setTimeout(() => triggerRef?.current?.focus(), 0);
      if (next) router.push(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [open, router, triggerRef]);

  // Dismiss without navigating: drop our history entry first (its popstate closes the panel).
  const dismiss = useCallback(() => {
    if (historyEntryRef.current) window.history.back();
    else { onCloseRef.current?.(); triggerRef?.current?.focus(); }
  }, [triggerRef]);

  const go = useCallback((href) => (e) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    if (navigatingRef.current) return; // rapid taps: navigate once
    navigatingRef.current = true;
    setPendingHref(href);
    if (historyEntryRef.current) {
      afterPopRef.current = href;
      window.history.back();
    } else {
      onCloseRef.current?.();
      router.push(href);
    }
  }, [router]);

  // Escape, focus trap, background scroll lock, focus in.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); dismiss(); return; }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const items = [...panelRef.current.querySelectorAll('a[href], button:not([disabled])')].filter((el) => !el.closest('[inert]') && el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0]; const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || !panelRef.current.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !panelRef.current.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    const html = document.documentElement;
    const scrollers = [html, document.body, ...document.querySelectorAll('main')];
    const saved = scrollers.map((el) => [el, el.style.overflow]);
    scrollers.forEach((el) => { el.style.overflow = 'hidden'; });
    html.dataset.menuOpen = 'true';
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      saved.forEach(([el, v]) => { el.style.overflow = v; });
      delete html.dataset.menuOpen;
      window.clearTimeout(focusTimer);
    };
  }, [open, dismiss]);

  if (typeof document === 'undefined') return null;
  const state = shown && open ? 'open' : 'closed';
  const toggle = (key) => setGroups((g) => ({ ...g, [key]: !g[key] }));

  const row = 'flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 text-left text-[15px] font-semibold text-foreground transition-[background-color,opacity] hover:bg-muted active:bg-muted active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
  const subRow = 'flex min-h-11 w-full items-center justify-between gap-3 rounded-lg py-1 pl-5 pr-2 text-left text-sm font-normal text-foreground/85 transition-[background-color,opacity] hover:bg-muted active:bg-muted active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
  const pendingCls = (href) => (pendingHref === href ? ' bg-muted' : '');

  const navRow = ({ href, label, testId, sub = false }) => (
    <Link key={testId} href={href} onClick={go(href)} className={(sub ? subRow : row) + pendingCls(href)} data-testid={testId}>
      <span className="min-w-0">{label}</span>
      <ChevronRight className={`${sub ? 'size-4' : 'size-[18px]'} shrink-0 text-muted-foreground`} aria-hidden="true" />
    </Link>
  );

  const group = (id, label, children) => {
    const expanded = groups[id];
    const contentId = `${titleId}-${id}`;
    return (
      <div key={id}>
        <button type="button" onClick={() => toggle(id)} aria-expanded={expanded} aria-controls={contentId} className={row} data-testid={`menu-group-${id}`}>
          <span>{label}</span>
          <ChevronDown className="lg-menu-chevron size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
        <div id={contentId} className="lg-menu-group" data-open={expanded ? 'true' : 'false'} inert={!expanded} data-testid={`menu-group-${id}-items`}>
          <div className="min-h-0 overflow-hidden">{children}</div>
        </div>
      </div>
    );
  };

  const langBtn = (code) => (
    <button
      type="button"
      onClick={() => { if (code !== locale) setLocale(code); }}
      aria-pressed={locale === code}
      data-testid={`menu-lang-${code}`}
      className={`flex h-11 min-w-11 items-center justify-center rounded-full px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
    >
      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${locale === code ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>{code.toUpperCase()}</span>
    </button>
  );

  return createPortal(
    <div className={`fixed inset-0 z-[60] ${open ? '' : 'pointer-events-none'}`} data-testid="consumer-menu-root">
      <div className="lg-menu-backdrop absolute inset-0 bg-black/40" data-state={state} onClick={dismiss} aria-hidden="true" data-testid="menu-backdrop" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-state={state}
        data-testid="consumer-menu"
        className="lg-menu-panel absolute inset-y-0 right-0 flex w-[min(88vw,380px)] flex-col bg-background text-foreground shadow-xl"
      >
        <h2 id={titleId} className="sr-only">{t('hdr.menu.title', 'Menu')}</h2>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/60 py-2 pl-5 pr-2">
          <BrandLogo width="104px" />
          <button ref={closeBtnRef} type="button" onClick={dismiss} aria-label={t('hdr.menu.close', 'Close menu')} data-testid="menu-close" className="flex size-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted active:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label={t('hdr.menu.title', 'Menu')} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-[max(20px,env(safe-area-inset-bottom))] pt-2" data-testid="menu-body">
          {session && (
            <div className="mb-1 border-b border-border/60 pb-1" data-testid="menu-account">
              <Link href={MENU_HREFS.profile} onClick={go(MENU_HREFS.profile)} className={row + pendingCls(MENU_HREFS.profile)} data-testid="menu-profile">
                <span className="flex min-w-0 items-center gap-3"><User className="size-[18px] shrink-0 text-primary" aria-hidden="true" />{t('hdr.menu.profile', 'My profile')}</span>
                <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
              <Link href={MENU_HREFS.favorites} onClick={go(MENU_HREFS.favorites)} className={row + pendingCls(MENU_HREFS.favorites)} data-testid="menu-favorites">
                <span className="flex min-w-0 items-center gap-3"><Heart className="size-[18px] shrink-0 text-primary" aria-hidden="true" />{t('hdr.menu.favorites', 'Favorites')}</span>
                <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
              <Link href={MENU_HREFS.invites} onClick={go(MENU_HREFS.invites)} className={row + pendingCls(MENU_HREFS.invites)} data-testid="menu-invites">
                <span className="flex min-w-0 items-center gap-3"><Mail className="size-[18px] shrink-0 text-primary" aria-hidden="true" />{t('hdr.menu.invites', 'My invitations')}</span>
                <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
              <Link href={MENU_HREFS.inviteNew} onClick={go(MENU_HREFS.inviteNew)} className={row + pendingCls(MENU_HREFS.inviteNew)} data-testid="menu-invite-new">
                <span className="flex min-w-0 items-center gap-3"><MailPlus className="size-[18px] shrink-0 text-primary" aria-hidden="true" />{t('hdr.menu.invite_new', 'Create an invitation')}</span>
                <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
              <button
                type="button"
                className={row}
                data-testid="menu-sign-out"
                onClick={async (e) => {
                  if (navigatingRef.current) return;
                  try { await signOut(); } catch { /* the provider clears the session either way */ }
                  go('/home')(e);
                }}
              >
                <span className="flex min-w-0 items-center gap-3"><LogOut className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />{t('hdr.menu.sign_out', 'Sign out')}</span>
              </button>
            </div>
          )}
          {navRow({ href: MENU_HREFS.how, label: t('hdr.menu.how', 'How does LocalGifts work?'), testId: 'menu-how' })}
          {group('about', t('hdr.menu.about', 'About LocalGifts'), <>
            {navRow({ sub: true, href: MENU_HREFS.story, label: t('hdr.menu.story', 'The concept'), testId: 'menu-story' })}
            {navRow({ sub: true, href: MENU_HREFS.giveExperience, label: t('hdr.menu.give_experience', 'For every moment'), testId: 'menu-give-experience' })}
            {navRow({ sub: true, href: MENU_HREFS.yourWay, label: t('hdr.menu.your_way', 'Make someone’s day'), testId: 'menu-your-way' })}
          </>)}

          {/* Featured: the local recommendation, directly above For businesses */}
          <Link href={MENU_HREFS.tip} onClick={go(MENU_HREFS.tip)} data-testid="menu-tip" className={`my-2 flex min-h-12 items-center gap-3 rounded-xl bg-accent px-3 text-[15px] font-semibold text-foreground transition-opacity active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary${pendingHref === MENU_HREFS.tip ? ' opacity-80' : ''}`}>
            <MapPin className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1">{t('hdr.menu.tip', 'Suggest a Local Favourite')}</span>
            <ChevronRight className="size-5 shrink-0 text-primary" aria-hidden="true" />
          </Link>

          {group('business', t('hdr.menu.business', 'For businesses'), <>
            {navRow({ sub: true, href: MENU_HREFS.bizHow, label: t('hdr.menu.biz_how', 'How it works for businesses'), testId: 'menu-biz-how' })}
            {navRow({ sub: true, href: MENU_HREFS.bizPricing, label: t('hdr.menu.biz_pricing', 'Pricing & benefits'), testId: 'menu-biz-pricing' })}
            {navRow({ sub: true, href: MENU_HREFS.bizPartner, label: t('hdr.menu.biz_partner', 'Become a partner'), testId: 'menu-biz-partner' })}
          </>)}
          <Link href={MENU_HREFS.businessCenter} onClick={go(MENU_HREFS.businessCenter)} aria-label={t('hdr.menu.business_center_aria', 'Business Center (leaves the consumer app)')} className={row + pendingCls(MENU_HREFS.businessCenter)} data-testid="menu-business-center">
            <span>{t('hdr.menu.business_center', 'Business Center')}</span>
            <ArrowUpRight className="size-5 shrink-0 text-foreground" aria-hidden="true" data-testid="menu-business-center-arrow" />
          </Link>
          {navRow({ href: MENU_HREFS.faq, label: t('hdr.menu.faq', 'Frequently asked questions'), testId: 'menu-faq' })}
          {navRow({ href: MENU_HREFS.help, label: t('hdr.menu.help', 'Help & contact'), testId: 'menu-help' })}

          <ThemeToggle className="mt-1" />
          <div className="flex min-h-11 items-center justify-between gap-3 px-2" data-testid="menu-language">
            <span id={`${titleId}-lang`} className="text-[15px] font-semibold">{t('hdr.menu.language', 'Language')}</span>
            <div role="group" aria-labelledby={`${titleId}-lang`} className="flex items-center">
              {langBtn('nl')}
              {langBtn('en')}
            </div>
          </div>

          <nav aria-label={t('hdr.menu.legal', 'Legal')} className="mt-1 flex flex-wrap items-center gap-x-1 px-2 text-xs text-muted-foreground" data-testid="menu-legal">
            <Link href={MENU_HREFS.terms} onClick={go(MENU_HREFS.terms)} className="inline-flex min-h-11 items-center underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="menu-terms">{t('hdr.menu.terms', 'Terms & Conditions')}</Link>
            <span aria-hidden="true">·</span>
            <Link href={MENU_HREFS.privacy} onClick={go(MENU_HREFS.privacy)} className="inline-flex min-h-11 items-center underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="menu-privacy">{t('hdr.menu.privacy', 'Privacy')}</Link>
            <span aria-hidden="true">·</span>
            <Link href={MENU_HREFS.cookies} onClick={go(MENU_HREFS.cookies)} className="inline-flex min-h-11 items-center underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="menu-cookies">{t('hdr.menu.cookies', 'Cookies')}</Link>
          </nav>
        </nav>
      </div>
    </div>,
    document.body,
  );
}
