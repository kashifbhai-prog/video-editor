import { useProjectStore } from '../store/projectStore';
import { useMediaStore } from '../store/mediaStore';
import { useUiStore } from '../store/uiStore';
import { sequenceDuration } from '../engine/timelineModel';
import { formatDuration } from '../utils/format';
import type { Clip, ProjectDocument } from '../types';
import { track } from './analytics';

// ---------------------------------------------------------------------------
// "Make it a Short / Reel": one click turns the project vertical (9:16) and
// makes the main video fill the tall frame, then checks what YouTube Shorts
// and Instagram Reels expect (length, captions). One undo step.
// ---------------------------------------------------------------------------

/** YouTube Shorts and Instagram Reels both allow up to 3 minutes. */
export const SHORTS_MAX_SECONDS = 180;

const near = (v: number | undefined, to: number) => Math.abs((v ?? to) - to) < 1e-3;

/**
 * Clips that should fill the vertical frame: pictures on the video tracks still
 * placed full-frame (not moved, resized or animated by the user – those are
 * left exactly as they are).
 */
export function fillCandidates(doc: ProjectDocument): Clip[] {
  const media = useMediaStore.getState().items;
  const videoTracks = new Set(doc.tracks.filter((t) => t.type === 'video' && !t.locked).map((t) => t.id));
  return Object.values(doc.clips).filter((c) => {
    if (c.text || !videoTracks.has(c.trackId) || c.fit === 'cover') return false;
    const kind = media.find((m) => m.id === c.mediaId)?.kind;
    if (kind !== 'video' && kind !== 'image') return false;
    const k = c.keyframes;
    const placed = !!(k?.x?.length || k?.y?.length || k?.scale?.length);
    return !placed && near(c.transform.x, 0) && near(c.transform.y, 0) && near(c.transform.scale, 1);
  });
}

export interface ShortReport {
  /** The project was not 9:16 before. */
  reshaped: boolean;
  filled: number;
  duration: number;
  tooLong: boolean;
  hasCaptions: boolean;
}

/** What the button would change and warn about (also used for the panel hint). */
export function shortStatus(doc: ProjectDocument): ShortReport {
  const duration = sequenceDuration(doc);
  return {
    reshaped: doc.canvas.aspectRatio !== '9:16',
    filled: fillCandidates(doc).length,
    duration,
    tooLong: duration > SHORTS_MAX_SECONDS,
    hasCaptions: doc.tracks.some((t) => t.captions && Object.values(doc.clips).some((c) => c.trackId === t.id)),
  };
}

export function makeShortOrReel(): ShortReport | null {
  const store = useProjectStore.getState();
  const notify = useUiStore.getState().notify;
  const doc = store.document;
  if (!Object.keys(doc.clips).length) {
    notify('Add a video to the timeline first.', 'info');
    return null;
  }
  const report = shortStatus(doc);
  if (!report.reshaped && !report.filled) {
    notify('The project is already a vertical Short / Reel (9:16, video fills the frame).', 'info');
  } else {
    const fill = fillCandidates(doc);
    store.transaction(() => {
      if (report.reshaped) useProjectStore.getState().setAspectRatio('9:16');
      for (const c of fill) useProjectStore.getState().updateClip(c.id, { fit: 'cover', transform: { ...c.transform, x: 0, y: 0, scale: 1 } });
    });
    const parts = ['Made vertical (9:16) for YouTube Shorts and Instagram Reels'];
    if (fill.length) parts.push(`${fill.length} clip${fill.length === 1 ? '' : 's'} now fill the frame (the sides are cropped; drag a clip in the player to show another part)`);
    notify(`${parts.join('; ')}. Undo with Ctrl+Z.`, 'success');
    track('make_short', { filled: fill.length, seconds: Math.round(report.duration) });
  }
  if (report.tooLong)
    notify(
      `The video is ${formatDuration(report.duration)} long. Shorts and Reels can be at most 3 minutes: shorten it, or use AI tools › Summary & highlights to make a highlight reel.`,
      'warning',
    );
  else if (!report.hasCaptions) notify('Tip: most Shorts and Reels are watched without sound. Add captions in the Captions panel.', 'info');
  return report;
}
