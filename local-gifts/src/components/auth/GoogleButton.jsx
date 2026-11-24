'use client';

/**
 * "Continue with Google" - the same button on Sign in and Sign up. The backend does the Google hop and brings the
 * person back to /auth/callback (see lib/auth/googleAuth.js).
 */
import Link from 'next/link';
import { useLocalization } from '@/providers/LocalizationProvider';
import { startGoogleSignIn } from '@/lib/auth/googleAuth';

function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.5-.8-3-.8-4.6s.3-3.1.8-4.6l-7.9-6.2C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.2z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

// `onBusinessClick`: on the sign-up page the link switches to the business form in place instead of reloading the page.
export function GoogleButton({ next = null, label, className = '', showBusinessNote = true, onBusinessClick = null }) {
  const { t, locale } = useLocalization();
  return (
    <div>
    <button
      type="button"
      data-testid="google-button"
      onClick={() => startGoogleSignIn({ next, locale })}
      className={`flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-border bg-background text-sm font-semibold text-foreground shadow-xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${className}`}
    >
      <GoogleG />
      {label ?? t('auth.google.continue', 'Continue with Google')}
    </button>
    {showBusinessNote && (
      <p data-testid="google-business-note" className="mt-2 text-center text-[11px] leading-snug text-muted-foreground">
        {t('auth.google.business_pre', 'Google creates a customer account. Running a business?')}{' '}
        <Link
          href="/sign-up?type=business"
          data-testid="google-business-link"
          onClick={(e) => { if (onBusinessClick) { e.preventDefault(); onBusinessClick(); } }}
          className="font-semibold text-primary underline underline-offset-2"
        >
          {t('auth.google.business_link', 'Register your business here')}
        </Link>
        {' '}{t('auth.google.business_post', '- otherwise that email can no longer be used for a business.')}
      </p>
    )}
    </div>
  );
}
