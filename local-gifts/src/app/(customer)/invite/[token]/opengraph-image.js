import { ImageResponse } from 'next/og';
import { fetchPublicInvite } from './fetchInvite';

/**
 * Invite V2 link preview (WhatsApp, iMessage, ...): 1200 x 630 PNG with the card front (colour or photo + text lines), the title and the
 * organiser. Generic LocalGifts image when the invitation is unknown or cancelled. Rendered with the built-in font (the card's woff2
 * files cannot be used by the image renderer), keeping each line's size, colour, weight and italic.
 */
export const alt = 'LocalGifts';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const CARD_W = 500;

export default async function Image({ params }) {
  const { token } = await params;
  const inv = await fetchPublicInvite(token);
  const ok = inv && inv.lifecycle !== 'cancelled';
  const front = ok ? inv.front ?? {} : {};
  const en = inv?.locale === 'en';
  const photo = front.mode === 'photo' && typeof front.photo_url === 'string' ? front.photo_url : null;
  const lines = ok ? (front.lines ?? []).filter((l) => l.text?.trim()).slice(0, 6) : [];
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', background: '#FBF6EC', padding: '0 64px', gap: 56 }}>
        <div style={{ position: 'relative', width: CARD_W, height: 550, borderRadius: 24, overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: front.bg_color || '#F9E1DC', boxShadow: '0 20px 40px rgba(0,0,0,0.18)', padding: 36 }}>
          {photo && <img src={photo} alt="" width={CARD_W} height={550} style={{ position: 'absolute', top: 0, left: 0, width: CARD_W, height: 550, objectFit: 'cover' }} />}
          {photo && <div style={{ position: 'absolute', top: 0, left: 0, width: CARD_W, height: 550, background: 'rgba(0,0,0,0.25)' }} />}
          {lines.length ? lines.map((l, i) => (
            <div key={i} style={{ display: 'flex', textAlign: 'center', color: l.color || '#3A1F1D', fontSize: Math.round((Number(l.size) || 24) * (CARD_W / 320)), fontWeight: l.font === 'serif' || l.font === 'sans' ? 700 : 400, fontStyle: l.font === 'italic' ? 'italic' : 'normal', letterSpacing: l.font === 'sans' && Number(l.size) <= 16 ? 3 : 0, lineHeight: 1.1, marginTop: 6 }}>{l.text}</div>
          )) : <div style={{ display: 'flex', fontSize: 64, color: '#9B1C2C', fontWeight: 700 }}>LocalGifts</div>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, color: '#1F2B4D' }}>
          <div style={{ display: 'flex', fontSize: 26, fontWeight: 700, letterSpacing: 4, color: '#9B1C2C' }}>{en ? "YOU'RE INVITED" : 'JE BENT UITGENODIGD'}</div>
          <div style={{ display: 'flex', fontSize: 56, fontWeight: 700, lineHeight: 1.1, marginTop: 16 }}>{ok ? inv.title : 'LocalGifts'}</div>
          {ok && inv.sender_name && <div style={{ display: 'flex', fontSize: 32, marginTop: 18 }}>{en ? `From ${inv.sender_name}` : `Van ${inv.sender_name}`}</div>}
          <div style={{ display: 'flex', fontSize: 26, marginTop: 40, color: '#9B1C2C', fontWeight: 700 }}>localgifts.</div>
        </div>
      </div>
    ),
    { ...size, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } },
  );
}
