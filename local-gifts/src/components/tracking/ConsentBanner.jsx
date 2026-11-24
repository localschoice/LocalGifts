'use client';

/**
 * Cookie choice (tracking option B): necessary (always on), analytics, marketing. Shown until a choice is stored, and again from
 * "Cookie settings" (CookieSettingsButton). Only the categories whose tool is configured are offered. Not modal: the page stays
 * usable, nothing optional runs until the visitor chooses. "Necessary only" is as prominent as "Accept all".
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Cookie } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { Switch } from '@/components/ui/switch';
import { ANALYTICS_AVAILABLE, MARKETING_AVAILABLE } from '@/lib/tracking/config';
import { useConsentStore } from '@/lib/tracking/consent';

const BTN = 'min-h-11 flex-1 rounded-full px-4 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

function Category({ id, title, description, checked, onChange, locked, lockedLabel }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl bg-muted/50 p-3">
      <div className="min-w-0">
        <p id={`${id}-label`} className="text-sm font-bold text-navy">{title}</p>
        <p id={`${id}-desc`} className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
      </div>
      {locked
        ? <span className="shrink-0 pt-0.5 text-xs font-semibold text-muted-foreground">{lockedLabel}</span>
        : <Switch checked={checked} onCheckedChange={onChange} aria-labelledby={`${id}-label`} aria-describedby={`${id}-desc`} className="mt-0.5" />}
    </div>
  );
}

export function ConsentBanner() {
  const { t } = useLocalization();
  const loaded = useConsentStore((s) => s.loaded);
  const consent = useConsentStore((s) => s.consent);
  const settingsOpen = useConsentStore((s) => s.settingsOpen);
  const save = useConsentStore((s) => s.save);
  const closeSettings = useConsentStore((s) => s.closeSettings);
  const visible = loaded && (!consent || settingsOpen);

  if (!visible) return null;
  // Remounted per opening so the toggles start from the stored choice.
  return <BannerCard key={settingsOpen ? 'settings' : 'first'} t={t} consent={consent} startExpanded={settingsOpen} save={save} onClose={consent ? closeSettings : null} />;
}

function BannerCard({ t, consent, startExpanded, save, onClose }) {
  const [expanded, setExpanded] = useState(startExpanded);
  const [analytics, setAnalytics] = useState(consent?.analytics ?? false);
  const [marketing, setMarketing] = useState(consent?.marketing ?? false);
  const headingRef = useRef(null);

  useEffect(() => {
    if (startExpanded) headingRef.current?.focus(); // opened from "Cookie settings": move focus into the panel
  }, [startExpanded]);

  useEffect(() => {
    if (!onClose) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <section
      role="region"
      aria-labelledby="lg-consent-title"
      data-testid="consent-banner"
      className="fixed inset-x-0 bottom-0 z-[70] px-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:bottom-4 sm:left-auto sm:right-4 sm:max-w-md sm:px-0 sm:pb-0"
    >
      <div className="max-h-[80vh] overflow-y-auto rounded-2xl bg-background p-5 shadow-xl ring-1 ring-black/10">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary"><Cookie className="size-5" aria-hidden="true" /></span>
          <div className="min-w-0">
            <h2 id="lg-consent-title" ref={headingRef} tabIndex={-1} className="text-base font-extrabold text-navy focus:outline-none">
              {t('tracking.banner.title', 'Cookies on LocalGifts')}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              {t('tracking.banner.body', 'We use necessary storage to make the site work. With your permission we also measure how the site is used (analytics) and show relevant ads (marketing). You can change your choice at any time via Cookie settings.')}{' '}
              <Link href="/profile/cookies" className="font-semibold text-primary underline underline-offset-2">{t('tracking.banner.policy_link', 'Cookie policy')}</Link>
            </p>
          </div>
        </div>

        {expanded && (
          <div className="mt-4 space-y-2" data-testid="consent-categories">
            <Category id="lg-consent-necessary" title={t('tracking.banner.necessary_title', 'Necessary')} description={t('tracking.banner.necessary_desc', 'Sign-in, your language, your checkout and this choice. Always on.')} locked lockedLabel={t('tracking.banner.always_on', 'Always on')} />
            {ANALYTICS_AVAILABLE && (
              <Category id="lg-consent-analytics" title={t('tracking.banner.analytics_title', 'Analytics')} description={t('tracking.banner.analytics_desc', 'PostHog (EU). Without permission we only count visits anonymously, without cookies. With permission we remember your visit so we can see which pages and steps help.')} checked={analytics} onChange={setAnalytics} />
            )}
            {MARKETING_AVAILABLE && (
              <Category id="lg-consent-marketing" title={t('tracking.banner.marketing_title', 'Marketing')} description={t('tracking.banner.marketing_desc', 'Meta (Facebook, Instagram) Pixel and Conversions API: to measure our ads and show you relevant ones. Your email is only sent hashed.')} checked={marketing} onChange={setMarketing} />
            )}
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {expanded ? (
            <button type="button" onClick={() => save({ analytics, marketing })} className={`${BTN} bg-primary text-primary-foreground`} data-testid="consent-save">
              {t('tracking.banner.save', 'Save choices')}
            </button>
          ) : (
            <button type="button" onClick={() => setExpanded(true)} className={`${BTN} border border-border bg-background text-navy`} data-testid="consent-customize">
              {t('tracking.banner.customize', 'Settings')}
            </button>
          )}
          <button type="button" onClick={() => save({ analytics: false, marketing: false })} className={`${BTN} border border-border bg-background text-navy`} data-testid="consent-necessary">
            {t('tracking.banner.necessary_only', 'Necessary only')}
          </button>
          <button type="button" onClick={() => save({ analytics: true, marketing: true })} className={`${BTN} bg-primary text-primary-foreground`} data-testid="consent-accept">
            {t('tracking.banner.accept_all', 'Accept all')}
          </button>
        </div>
      </div>
    </section>
  );
}
