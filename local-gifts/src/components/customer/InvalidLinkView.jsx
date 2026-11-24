'use client';

/**
 * The shared "this link doesn't work" dead-end screen (spec state `state.invalid_link`, mock page 43 "Dit cadeau kunnen we niet
 * openen") - shared by the reveal flow and the review flow, now drawn with the same StatusScreen layout as the other exception states
 * (big title, soft info circle, message, small note, one primary "get help" action).
 *
 * Copy is customizable via props since "ask the sender to check the original Gift email" (the reveal flow's own wording) doesn't fit a
 * review invite. `subtext` is the message, `footnote` the small muted note. `backLabel={null}` drops the secondary link (the mock has
 * only the one action).
 */
import { useRouter } from 'next/navigation';
import { StatusScreen } from '@/components/customer/StatusScreen';

export function InvalidLinkView({
  heading = "This link isn't available",
  subtext = 'It may be invalid, expired or replaced.',
  footnote,
  helpLabel = 'Get help',
  backHref = '/discover',
  backLabel = 'Back to Discover',
  showLanguage = true, // pages under /gifts already float their own NL | EN switch
}) {
  const router = useRouter();
  const actions = [{ label: helpLabel, href: '/support', variant: 'primary', testId: 'invalid-link-help' }];
  if (backLabel) actions.push({ label: backLabel, href: backHref, variant: 'link' });
  return (
    <StatusScreen
      testId="invalid-link-view"
      title={heading}
      message={subtext}
      note={footnote}
      actions={actions}
      showLanguage={showLanguage}
      onBack={() => { if (typeof window !== 'undefined' && window.history.length > 1) router.back(); else router.push(backHref); }}
    />
  );
}
