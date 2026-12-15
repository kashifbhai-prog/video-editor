import type { AnimatableProperty, Clip, MediaItem, MediaKind, ProjectDocument, TrackType } from '../types';
import { createId } from '../utils/id';
import { shiftKeyframes, splitKeyframes } from './keyframes';

// ---------------------------------------------------------------------------
// Pure timeline model: timing math, placement, trimming and splitting.
// No React / store dependencies, so the same rules can drive the UI, the
// playback engine and (Phase 4) the export renderer.
// ---------------------------------------------------------------------------

/** Shortest clip the editor allows, in timeline seconds. */
export const MIN_CLIP_DURATION = 0.1;
/** Default length of an image clip, in seconds. */
export const DEFAULT_IMAGE_DURATION = 5;
const EPS = 1e-6;

/**
 * Rounds a timeline time to the nearest frame boundary. Edit points (cuts,
 * trims, moves, the paused playhead) live on the frame grid, so adjacent clips
 * can't be left with sub-frame gaps that flash the background during playback.
 */
export const quantizeToFrame = (t: number, fps: number) => Math.max(0, Math.round(t * fps) / fps);

export const clipDuration = (c: Pick<Clip, 'sourceIn' | 'sourceOut' | 'speed'>) => (c.sourceOut - c.sourceIn) / c.speed;
export const clipEnd = (c: Clip) => c.start + clipDuration(c);

/** Media kinds each track type accepts. */
const TRACK_ACCEPTS: Record<TrackType, MediaKind[]> = {
  video: ['video', 'image'],
  overlay: ['video', 'image'],
  audio: ['audio'],
  text: [],
};

export const trackAccepts = (trackType: TrackType, kind: MediaKind) => TRACK_ACCEPTS[trackType].includes(kind);

/** Text clips have no media; they live on text tracks only. */
export const isTextClip = (c: Pick<Clip, 'text'>) => !!c.text;

/** Stills (images, text) have no time-based source: their range is just a display length. */
export const isStillClip = (c: Pick<Clip, 'text'>, media: Pick<MediaItem, 'kind'> | undefined) => !!c.text || media?.kind === 'image';

/** Track type to create when media is dropped on "new track". */
export const newTrackTypeFor = (kind: MediaKind): 'overlay' | 'audio' => (kind === 'audio' ? 'audio' : 'overlay');

/** Longest source range the media allows (Infinity for stills). */
export function sourceLimit(media: Pick<MediaItem, 'kind' | 'duration'> | undefined): number {
  if (!media || media.kind === 'image') return Infinity;
  return media.duration ?? Infinity;
}

/** Natural clip length for a media item. */
export function defaultClipLength(media: Pick<MediaItem, 'kind' | 'duration'>): number {
  if (media.kind === 'image') return DEFAULT_IMAGE_DURATION;
  return media.duration && media.duration > 0 ? media.duration : DEFAULT_IMAGE_DURATION;
}

/** Clips on a track ordered by start, optionally excluding some ids. */
export function clipsOnTrack(doc: Pick<ProjectDocument, 'clips'>, trackId: string, exclude?: ReadonlySet<string>): Clip[] {
  return Object.values(doc.clips)
    .filter((c) => c.trackId === trackId && !exclude?.has(c.id))
    .sort((a, b) => a.start - b.start);
}

export const rangesOverlap = (aStart: number, aEnd: number, bStart: number, bEnd: number) =>
  aStart < bEnd - EPS && bStart < aEnd - EPS;

export function isRangeFree(clips: Clip[], start: number, duration: number): boolean {
  const end = start + duration;
  return start >= -EPS && clips.every((c) => !rangesOverlap(start, end, c.start, clipEnd(c)));
}

/**
 * Overlap policy: clips on one track never overlap. If the desired position is
 * occupied, the clip is placed in the nearest free gap (before or after the
 * blocking clips) – non-destructive and predictable.
 */
export function resolvePlacement(clips: Clip[], desiredStart: number, duration: number): number {
  const desired = Math.max(0, desiredStart);
  if (isRangeFree(clips, desired, duration)) return desired;
  const candidates = [0];
  for (const c of clips) {
    candidates.push(clipEnd(c));
    candidates.push(c.start - duration);
  }
  let best = Infinity;
  for (const cand of candidates) {
    if (cand < -EPS || !isRangeFree(clips, cand, duration)) continue;
    if (Math.abs(cand - desired) < Math.abs(best - desired)) best = Math.max(0, cand);
  }
  // A slot after the last clip always exists, so `best` is finite.
  return Number.isFinite(best) ? best : Math.max(desired, ...clips.map(clipEnd));
}

/** End of the last clip = length of the edited sequence. */
export function sequenceDuration(doc: Pick<ProjectDocument, 'clips'>): number {
  let end = 0;
  for (const c of Object.values(doc.clips)) end = Math.max(end, clipEnd(c));
  return end;
}

/** The longest stretch between 0 and the end of the timeline where no clip plays. */
export function longestEmptyGap(doc: Pick<ProjectDocument, 'clips'>): { start: number; length: number } {
  const spans = Object.values(doc.clips)
    .map((c) => [c.start, clipEnd(c)] as const)
    .sort((a, b) => a[0] - b[0]);
  let best = { start: 0, length: 0 };
  let covered = 0;
  for (const [s, e] of spans) {
    if (s - covered > best.length) best = { start: covered, length: s - covered };
    covered = Math.max(covered, e);
  }
  return best;
}

/** Snaps `time` to the closest candidate within `threshold` seconds. */
export function snapTime(time: number, candidates: number[], threshold: number): { time: number; snapped: boolean } {
  let best = time;
  let dist = threshold;
  for (const c of candidates) {
    const d = Math.abs(c - time);
    if (d <= dist) {
      dist = d;
      best = c;
    }
  }
  return { time: best, snapped: best !== time };
}

type TrimResult = Pick<Clip, 'start' | 'sourceIn' | 'sourceOut'>;

/**
 * Moves the clip's left edge to `newStart` (timeline seconds), keeping the
 * right edge fixed. Clamped to: timeline 0, the previous clip, the start of
 * the source media and the minimum clip length.
 */
export function trimLeft(clip: Clip, newStart: number, media: MediaItem | undefined, neighbours: Clip[]): TrimResult {
  const end = clipEnd(clip);
  const prevEnd = neighbours.filter((c) => c.id !== clip.id && clipEnd(c) <= clip.start + EPS).reduce((m, c) => Math.max(m, clipEnd(c)), 0);
  const isStill = isStillClip(clip, media);
  // How far left the source allows (stills can extend indefinitely). A reversed
  // clip's left edge shows its source OUT point, so it extends towards the media end.
  const sourceMin = isStill
    ? -Infinity
    : clip.reversed
      ? clip.start - (sourceLimit(media) - clip.sourceOut) / clip.speed
      : clip.start - clip.sourceIn / clip.speed;
  const lo = Math.max(0, prevEnd, sourceMin);
  // A clip already shorter than the minimum may shrink no further, but must not grow.
  const hi = end - Math.min(MIN_CLIP_DURATION, end - clip.start);
  const start = Math.min(hi, Math.max(lo, newStart));
  if (isStill) return { start, sourceIn: 0, sourceOut: (end - start) * clip.speed };
  if (clip.reversed) return { start, sourceIn: clip.sourceIn, sourceOut: clip.sourceOut - (start - clip.start) * clip.speed };
  return { start, sourceIn: clip.sourceIn + (start - clip.start) * clip.speed, sourceOut: clip.sourceOut };
}

/**
 * Moves the clip's right edge to `newEnd`, keeping the left edge fixed.
 * Clamped to: the next clip, the end of the source media and the minimum length.
 */
export function trimRight(clip: Clip, newEnd: number, media: MediaItem | undefined, neighbours: Clip[]): TrimResult {
  const nextStart = neighbours
    .filter((c) => c.id !== clip.id && c.start >= clipEnd(clip) - EPS)
    .reduce((m, c) => Math.min(m, c.start), Infinity);
  const isStill = isStillClip(clip, media);
  // A reversed clip's right edge shows its source IN point: it can extend back to source 0.
  const maxBySource = isStill
    ? Infinity
    : clip.reversed
      ? clip.start + clip.sourceOut / clip.speed
      : clip.start + (sourceLimit(media) - clip.sourceIn) / clip.speed;
  const lo = clip.start + Math.min(MIN_CLIP_DURATION, clipDuration(clip));
  const hi = Math.min(nextStart, maxBySource);
  const end = Math.max(lo, Math.min(hi, newEnd));
  if (clip.reversed && !isStill) return { start: clip.start, sourceIn: clip.sourceOut - (end - clip.start) * clip.speed, sourceOut: clip.sourceOut };
  return { start: clip.start, sourceIn: clip.sourceIn, sourceOut: clip.sourceIn + (end - clip.start) * clip.speed };
}

/**
 * Splits a clip at timeline time `t`. Returns [left, right] or null when `t`
 * is not strictly inside the clip (or would create a too-short part).
 * Both halves keep the same source media and properties.
 */
/**
 * A split must leave both parts at least MIN_CLIP_DURATION long – the same
 * minimum trimming enforces, so every part a split creates stays trimmable.
 */
export const canSplitAt = (clip: Clip, t: number) =>
  t >= clip.start + MIN_CLIP_DURATION - EPS && t <= clipEnd(clip) - MIN_CLIP_DURATION + EPS;

export function splitClip(clip: Clip, t: number, newId: string, isStill: boolean): [Clip, Clip] | null {
  if (!canSplitAt(clip, t)) return null;
  return splitClipAt(clip, t, newId, isStill);
}

/**
 * splitClip without the minimum-length rule – for edits that keep only ONE of
 * the parts (ripple cuts, highlight crops), where the other part may be tiny.
 */
export function splitClipAt(clip: Clip, t: number, newId: string, isStill: boolean): [Clip, Clip] {
  const end = clipEnd(clip);
  let left: Clip;
  let right: Clip;
  if (isStill) {
    left = { ...clip, sourceIn: 0, sourceOut: (t - clip.start) * clip.speed };
    right = { ...clip, id: newId, start: t, sourceIn: 0, sourceOut: (end - t) * clip.speed };
  } else if (clip.reversed) {
    // Reversed: the left part plays sourceOut → cut, the right part cut → sourceIn.
    const cut = clip.sourceOut - (t - clip.start) * clip.speed;
    left = { ...clip, sourceIn: cut };
    right = { ...clip, id: newId, start: t, sourceOut: cut };
  } else {
    const cut = clip.sourceIn + (t - clip.start) * clip.speed;
    left = { ...clip, sourceOut: cut };
    right = { ...clip, id: newId, start: t, sourceIn: cut };
  }
  // Keyframes: each part keeps its own, with a boundary key so animation is continuous across the cut.
  if (clip.keyframes) {
    const lk: NonNullable<Clip['keyframes']> = {};
    const rk: NonNullable<Clip['keyframes']> = {};
    for (const prop of Object.keys(clip.keyframes) as AnimatableProperty[]) {
      const list = clip.keyframes[prop];
      if (!list?.length) continue;
      const [l, r] = splitKeyframes(list, t - clip.start, () => createId('kf'));
      lk[prop] = l;
      rk[prop] = r;
    }
    left.keyframes = lk;
    right.keyframes = rk;
  }
  // Entrance animation stays on the left part, exit animation moves to the right part.
  if (clip.animation) {
    left.animation = { ...clip.animation, out: { ...clip.animation.out, type: 'none' } };
    right.animation = { ...clip.animation, in: { ...clip.animation.in, type: 'none' } };
  }
  // Audio fades likewise: fade-in stays on the left part, fade-out on the right part.
  if (clip.audio && (clip.audio.fadeIn || clip.audio.fadeOut)) {
    left.audio = { ...clip.audio, fadeOut: 0 };
    right.audio = { ...clip.audio, fadeIn: 0 };
  }
  return [left, right];
}

/** Keeps keyframes attached to the content when a trim moves the clip's start. */
export function retimeKeyframesForTrim(clip: Clip, newStart: number): Clip['keyframes'] {
  if (!clip.keyframes || Math.abs(newStart - clip.start) < 1e-9) return clip.keyframes;
  const out: NonNullable<Clip['keyframes']> = {};
  for (const prop of Object.keys(clip.keyframes) as AnimatableProperty[]) {
    const list = clip.keyframes[prop];
    if (list) out[prop] = shiftKeyframes(list, clip.start - newStart);
  }
  return out;
}

// ---- Magnetic main track ------------------------------------------------------------
// With the main-track magnet on, the main track behaves like CapCut's: trimming a
// clip never leaves a gap – the clip stays where it is and every later clip on the
// track moves by the change in length (left on a shorter clip, right on a longer
// one). Deleting a clip closes its gap the same way.

/**
 * trimLeft without the timeline limits (time 0 and the previous clip): on a
 * magnetic track the clip doesn't move, so only the source media and the
 * minimum length limit how far its start can be trimmed or extended. Returns
 * the "virtual" new left edge – where the start would be if the clip moved.
 */
export function trimLeftFree(clip: Clip, newStart: number, media: MediaItem | undefined): TrimResult {
  const OFFSET = 1e5; // shift far right so time 0 never limits an extension
  const r = trimLeft({ ...clip, start: clip.start + OFFSET }, newStart + OFFSET, media, []);
  return { ...r, start: r.start - OFFSET };
}

/** trimRight without the next-clip limit (later clips move out of the way). */
export const trimRightFree = (clip: Clip, newEnd: number, media: MediaItem | undefined): TrimResult => trimRight(clip, newEnd, media, []);

/**
 * Applies a trim on a magnetic track. `timing` is the free trim result
 * (trimLeftFree / trimRightFree). The clip keeps its start; later clips on the
 * same track move by the change in length. Returns every changed clip.
 */
export function rippleTrim(doc: Pick<ProjectDocument, 'clips'>, clip: Clip, timing: TrimResult): Record<string, Clip> {
  const oldEnd = clipEnd(clip);
  const trimmed: Clip = {
    ...clip,
    start: clip.start,
    sourceIn: timing.sourceIn,
    sourceOut: timing.sourceOut,
  };
  // Keyframes follow the content: a left trim removes (or adds) content before
  // them, exactly as if the start had moved to timing.start.
  if (clip.keyframes) trimmed.keyframes = retimeKeyframesForTrim(clip, timing.start);
  const delta = clipDuration(trimmed) - clipDuration(clip);
  const out: Record<string, Clip> = { [clip.id]: trimmed };
  if (Math.abs(delta) < EPS) return out;
  for (const c of clipsOnTrack(doc, clip.trackId)) {
    if (c.id !== clip.id && c.start >= oldEnd - EPS) out[c.id] = { ...c, start: Math.max(0, c.start + delta) };
  }
  return out;
}

/**
 * Magnetic main track reorder: `others` (the track's clips without the dragged
 * one) are laid end to end from 0. When `dragged` is given, it is inserted at
 * time `at` (the pointer) – before the first clip whose centre lies after it –
 * so dragging a clip past the middle of its neighbour swaps the two, with no gaps.
 */
export function packTrack(others: Clip[], dragged?: { id: string; at: number; duration: number }): { id: string; start: number }[] {
  const sorted = [...others].sort((a, b) => a.start - b.start);
  const seq: { id: string; duration: number }[] = sorted.map((c) => ({ id: c.id, duration: clipDuration(c) }));
  if (dragged) {
    let i = sorted.findIndex((c) => c.start + clipDuration(c) / 2 > dragged.at);
    if (i < 0) i = sorted.length;
    seq.splice(i, 0, { id: dragged.id, duration: dragged.duration });
  }
  let t = 0;
  return seq.map((s) => {
    const out = { id: s.id, start: t };
    t += s.duration;
    return out;
  });
}

/**
 * Closes the gaps left by deleted clips on a magnetic track: every remaining
 * clip moves left by the total length of the deleted clips that were before it.
 */
export function closeGaps(remaining: Clip[], deleted: Clip[]): Record<string, Clip> {
  const out: Record<string, Clip> = {};
  for (const c of remaining) {
    const shift = deleted.filter((d) => d.trackId === c.trackId && clipEnd(d) <= c.start + EPS).reduce((s, d) => s + clipDuration(d), 0);
    if (shift > EPS) out[c.id] = { ...c, start: Math.max(0, c.start - shift) };
  }
  return out;
}

/** Source time shown at timeline time `t` for a clip (no bounds check). */
export const sourceTimeAt = (clip: Clip, t: number) =>
  clip.reversed ? clip.sourceOut - (t - clip.start) * clip.speed : clip.sourceIn + (t - clip.start) * clip.speed;

export const isClipActiveAt = (clip: Clip, t: number) => t >= clip.start - EPS && t < clipEnd(clip) - EPS;
