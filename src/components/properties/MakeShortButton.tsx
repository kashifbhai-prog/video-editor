import { Smartphone } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useMediaStore } from '../../store/mediaStore';
import { makeShortOrReel, shortStatus, SHORTS_MAX_SECONDS } from '../../services/shortsService';
import { formatDuration } from '../../utils/format';
import { Button } from '../controls/Button';

/** One click: vertical 9:16 project, main video filling the frame, length / captions check. */
export function MakeShortButton({ showStatus = true }: { showStatus?: boolean }) {
  const doc = useProjectStore((s) => s.document);
  useMediaStore((s) => s.items); // fill candidates depend on the media kinds
  const empty = !Object.keys(doc.clips).length;
  const st = shortStatus(doc);
  const done = !st.reshaped && !st.filled;
  return (
    <div className="space-y-1.5">
      <Button variant={done ? 'secondary' : 'primary'} className="w-full" disabled={empty} onClick={makeShortOrReel} data-testid="make-short">
        <Smartphone size={13} /> Make it a Short / Reel
      </Button>
      {showStatus && (
        <p className="text-[10px] leading-relaxed text-fg-subtle">
          {empty
            ? 'Add a video to the timeline first.'
            : done
              ? `Vertical 9:16 ✓ · ${formatDuration(st.duration)}${st.tooLong ? ` – longer than ${SHORTS_MAX_SECONDS / 60} min` : ''}${st.hasCaptions ? ' · captions ✓' : ' · no captions yet'}`
              : 'Turns the project vertical (9:16) for YouTube Shorts, Instagram Reels and TikTok, and makes the video fill the tall frame.'}
        </p>
      )}
    </div>
  );
}
