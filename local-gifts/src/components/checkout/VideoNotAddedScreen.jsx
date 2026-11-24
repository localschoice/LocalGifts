'use client';

/**
 * Mock page 42, "Deze video is niet toegevoegd.": the full-screen exception view for a video that could not be added.
 * Built on the shared StatusScreen. It is NOT wired in yet: VideoMessageUpload (owned by another agent) still shows its inline
 * error row. To use it, render this instead of Personalise while the upload error is set:
 *   <VideoNotAddedScreen message={error} onPickAnother={() => fileInputRef.current?.click()} onContinueWithout={() => setError(null)} />
 * `message` is optional (defaults to the generic "upload a supported video of at most 30 seconds"); `feeCents` defaults to 99.
 */
import { StatusScreen } from '@/components/customer/StatusScreen';
import { formatEuroFull } from '@/lib/formatCustomer';
import { useLocalization } from '@/providers/LocalizationProvider';

export function VideoNotAddedScreen({ message, feeCents = 99, onPickAnother, onContinueWithout, onBack }) {
  const { t } = useLocalization();
  return (
    <StatusScreen
      testId="video-not-added"
      onBack={onBack ?? onContinueWithout}
      title={t('checkout.video_error.title', 'This video was not added.')}
      message={message || t('checkout.video_error.message', 'Upload a supported video of 30 seconds or less.')}
      note={t('checkout.video_error.note', 'Or continue without a video. Then {fee} no longer applies.').replace('{fee}', formatEuroFull(feeCents))}
      actions={[
        { label: t('checkout.video_error.pick_another', 'Choose another video'), onClick: onPickAnother, testId: 'video-retry' },
        { label: t('checkout.video_error.continue_without', 'Continue without video'), onClick: onContinueWithout, variant: 'link', testId: 'video-skip' },
      ]}
    />
  );
}
