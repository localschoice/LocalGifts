// A3: a private page. /business/* is already disallowed in robots.js and sends X-Robots-Tag; this keeps the same rule in the markup, and
// the title carries no business data for a link preview to pick up.
export const metadata = {
  title: 'Localgifts Business',
  robots: { index: false, follow: false, nocache: true },
};

export default function StorePreviewLayout({ children }) {
  return children;
}
