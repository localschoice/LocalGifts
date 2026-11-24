import { PurchasedTermsScreen } from '@/components/voucher/PurchasedTermsScreen';

/** Voucher Strategy 1.0, spec section 5: the permanent "Bekijk alle Gift-voorwaarden" page. No account needed, and no code or QR on it. */
export const metadata = { title: 'Gift-voorwaarden | LocalGifts', robots: { index: false, follow: false } };

export default async function GiftTermsPage({ params }) {
  const { token } = await params;
  return <PurchasedTermsScreen token={token} />;
}
