'use client';

/**
 * Where a redemption QR lands when it is opened with a normal phone camera. Redeeming happens only in the authenticated staff screen, so
 * this page never looks the token up itself, and scanning alone cannot use a Gift.
 *
 * #69/#70 (19 Nov 2026): the staff button now carries the token into the staff screen (`/business/redeem?code=`), which runs the normal
 * authenticated check straight away, instead of sending staff to an empty scanner to scan the same QR a second time. A device that is
 * signed in as a business account is forwarded there automatically. Anyone else only sees this page: the staff screen itself still
 * requires a business session or Redeem PIN, so the link grants nothing.
 */
import { useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { QrCode } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { businessApi } from '@/services/api';
import { voucherCopy } from '@/lib/voucher/copy';

export default function GiftRedeemLandingPage() {
  const { locale } = useLocalization();
  const t = voucherCopy(locale);
  const { token } = useParams();
  const router = useRouter();
  const staffHref = `/business/redeem?code=${encodeURIComponent(token ?? '')}`;
  const { session } = useCustomerAuth();
  const { data: business } = useQuery({
    queryKey: ['business-session'],
    queryFn: () => businessApi.getSession().then((res) => res.data),
    enabled: !!session,
    staleTime: 30 * 1000,
    retry: false,
  });
  const isBusiness = !!session && !!business;

  useEffect(() => {
    if (isBusiness && token) router.replace(staffHref);
  }, [isBusiness, token, staffHref, router]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <QrCode className="size-10 text-primary" aria-hidden="true" />
      <h1 className="text-2xl font-extrabold text-navy">{t('voucher.redeem_landing.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('voucher.redeem_landing.body')}</p>
      <Link href={staffHref} data-testid="redeem-landing-staff" className="flex min-h-11 w-full items-center justify-center rounded-2xl bg-primary px-4 text-sm font-bold text-primary-foreground">{t('voucher.redeem_landing.staff')}</Link>
      <Link href="/" className="text-sm font-semibold text-primary underline">{t('voucher.redeem_landing.home')}</Link>
    </main>
  );
}
