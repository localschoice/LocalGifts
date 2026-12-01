// Shoppable collection page (brief 1 Dec 2026, #10): the public, shareable URL of one active Ontdek story. Inside the customer shell (header +
// bottom navigation, as in the reference). Link previews carry the collection's title, short description and cover; an unknown or inactive
// collection is a real 404 (not publicly accessible).
import { notFound } from 'next/navigation';
import { CollectionScreen } from '@/components/collections/CollectionScreen';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://local-gifts.vercel.app').replace(/\/$/, '');

async function loadCollection(slug) {
  try {
    const res = await fetch(`${API}/api/lg/collections/${encodeURIComponent(slug)}?limit=1`, { next: { revalidate: 60 } });
    if (res.status === 404) return { missing: true };
    if (!res.ok) return { collection: null };
    return { collection: (await res.json()).collection ?? null };
  } catch {
    return { collection: null }; // API unreachable: the page itself still loads (client fetch + its own error state)
  }
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const { collection } = await loadCollection(slug);
  if (!collection) return { title: 'LocalGifts' };
  const title = `${collection.name?.nl || collection.name?.en} | LocalGifts`;
  const description = collection.description?.nl || collection.description?.en || undefined;
  const images = collection.cover_url ? [{ url: collection.cover_url }] : undefined;
  return {
    metadataBase: new URL(SITE),
    title,
    description,
    alternates: { canonical: `/collections/${collection.slug}` },
    openGraph: { type: 'website', siteName: 'LocalGifts', title, description, url: `/collections/${collection.slug}`, images },
    twitter: { card: images ? 'summary_large_image' : 'summary', title, description, images: images?.map((i) => i.url) },
  };
}

export default async function Page({ params }) {
  const { slug } = await params;
  const { missing } = await loadCollection(slug);
  if (missing) notFound();
  return <CollectionScreen slug={slug} />;
}
