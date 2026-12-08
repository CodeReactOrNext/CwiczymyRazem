import { takeThumbnail } from "feature/improv/utils/improvLink";
import { Play } from "lucide-react";

interface RecordingThumbProps {
  videoUrl: string | undefined;
  /** Opens the recording in the app's player. Without it the thumbnail goes to the video itself. */
  onOpen?: () => void;
}

const THUMB_CLASS =
  "group/thumb relative block h-[108px] w-48 overflow-hidden rounded-lg bg-black";

/**
 * A recording as its video's thumbnail. It opens what the recording's name in the sentence above
 * opens, so it stays out of the tab order and off screen readers. A link with no picture to show
 * (Instagram, TikTok) renders nothing, and the sentence stands alone.
 */
export const RecordingThumb = ({ videoUrl, onOpen }: RecordingThumbProps) => {
  const thumbnail = videoUrl ? takeThumbnail(videoUrl) : null;
  if (!thumbnail) return null;

  const picture = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={thumbnail}
        alt=''
        loading='lazy'
        className='h-full w-full object-cover'
      />
      <span className='force-dark absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover/thumb:bg-black/10'>
        <span className='flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white'>
          <Play className='ml-0.5 h-5 w-5 fill-current' />
        </span>
      </span>
    </>
  );

  return onOpen ? (
    <button
      type='button'
      tabIndex={-1}
      aria-hidden='true'
      onClick={onOpen}
      className={THUMB_CLASS}>
      {picture}
    </button>
  ) : (
    <a
      href={videoUrl}
      target='_blank'
      rel='noopener noreferrer'
      tabIndex={-1}
      aria-hidden='true'
      className={THUMB_CLASS}>
      {picture}
    </a>
  );
};
