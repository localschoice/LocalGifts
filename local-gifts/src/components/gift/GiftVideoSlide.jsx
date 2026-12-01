'use client';

/**
 * #9 Gift video (brief 1 Dec 2026): the Gift's one optional business video as the last item of the Gift page gallery. A recognisable
 * round play button over the first frame; tapping it plays the video inline (muted at first, the browser's own controls let the visitor
 * turn on sound). The URL is a short-lived signed link from the API.
 */
import { useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

export function GiftVideoSlide({ video }) {
  const { t } = useLocalization();
  const ref = useRef(null);
  const [playing, setPlaying] = useState(false);
  return (
    <div className="absolute inset-0 bg-black" data-testid="gift-video">
      <video
        ref={ref}
        src={`${video.url}${video.url.includes('#') ? '' : '#t=0.1'}`}
        muted
        playsInline
        preload="metadata"
        controls={playing}
        onPause={() => { if (ref.current?.ended) setPlaying(false); }}
        className="size-full object-cover"
        data-testid="gift-video-player"
      />
      {!playing && (
        <button
          type="button"
          onClick={() => { setPlaying(true); ref.current?.play().catch(() => {}); }}
          aria-label={t('gift.video_play', 'Play video')}
          className="absolute inset-0 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
          data-testid="gift-video-play"
        >
          <span className="flex size-16 items-center justify-center rounded-full bg-black/55 text-white ring-2 ring-white/80 backdrop-blur-sm">
            <Play className="ml-1 size-7 fill-current" aria-hidden="true" />
          </span>
        </button>
      )}
    </div>
  );
}
