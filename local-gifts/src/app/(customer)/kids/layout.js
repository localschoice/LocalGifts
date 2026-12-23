import { KidsLinkScope } from '@/components/kids/KidsLinkScope';

// LocalGifts for Kids (Phase 1): Kids pages outside the tab shell (Gift, Store, My Gift detail) carry the same orange theme tokens as the
// shell's WorldFrame and keep links inside the Kids world. The world is a context only: the server still decides what these pages may
// show (world=kids).
export default function KidsStandaloneLayout({ children }) {
  return <KidsLinkScope className="theme-kids min-h-dvh" data-world="kids">{children}</KidsLinkScope>;
}
